// Checks Coingecko's wallet-trades feed against Solana itself: for a random sample of a wallet's
// swaps, the amounts Coingecko reports are compared with the wallet's actual balance changes in
// the transaction (read over Solana RPC). Read-only; nothing is signed or sent.
//
// usage: node --env-file=.env.local scripts/check-against-chain.mjs [wallet] [count=50] [days=30] [seed=1]
//
// Needs COINGECKO_API_KEY (Analyst plan or above). RPC: SOLANA_RPC_URL if set, else Helius when
// HELIUS_API_KEY is set, else the public mainnet RPC. Keys and the RPC URL are never printed.
// Only transactions with a single trade are sampled, so a multi-hop route can't blur the comparison.
// On the SOL side it also says where the SOL beyond the trade went (fees sent to other addresses,
// token-account rent), read from each transaction's instructions.

const WALLET = process.argv[2] ?? "H4osqQzpS9NMywUemGAdytntePEtP1ZvSrsSoW1bVRRC"; // the busy sample wallet
const COUNT = Number(process.argv[3] ?? 50);
const DAYS = Math.min(30, Number(process.argv[4] ?? 30)); // the endpoint allows 30 days per request
const SEED = Number(process.argv[5] ?? 1);

const WSOL = "So11111111111111111111111111111111111111112";
const CG = process.env.COINGECKO_API_BASE || "https://pro-api.coingecko.com/api/v3";
const KEY = process.env.COINGECKO_API_KEY;
if (!KEY) throw new Error("COINGECKO_API_KEY is not set: run with --env-file=.env.local");
const RPC =
  process.env.SOLANA_RPC_URL ||
  (process.env.HELIUS_API_KEY ? `https://mainnet.helius-rpc.com/?api-key=${process.env.HELIUS_API_KEY}` : "https://api.mainnet-beta.solana.com");
const rpcName = process.env.SOLANA_RPC_URL ? "SOLANA_RPC_URL" : process.env.HELIUS_API_KEY ? "Helius" : "public mainnet RPC";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const minute = (ms) => new Date(ms).toISOString().slice(0, 16);
const short = (s) => `${s.slice(0, 4)}…${s.slice(-4)}`;

/** A small seeded random generator, so the same seed picks the same sample from the same trades. */
function mulberry32(a) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

async function retrying(what, fn) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (e) {
      if (attempt >= 4) throw new Error(`${what} failed after retries (${e instanceof Error ? e.message.slice(0, 80) : "error"})`);
      await sleep(1000 * 2 ** attempt);
    }
  }
}

/** Every trade Coingecko lists for the wallet in the window, all cursor pages. */
async function trades(from, to) {
  const rows = [];
  let cursor = null;
  do {
    const q = new URLSearchParams({ from: minute(from), to: minute(to), per_page: "300", include_anomalous: "true" });
    if (cursor) q.set("cursor", cursor);
    const page = await retrying("Coingecko wallet trades", async () => {
      const res = await fetch(`${CG}/onchain/networks/solana/wallets/${WALLET}/trades?${q}`, { headers: { "x-cg-pro-api-key": KEY, accept: "application/json" } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    });
    rows.push(...page.data);
    cursor = page.meta?.next_cursor ?? null;
  } while (cursor);
  return rows;
}

/** One transaction, parsed; null if it can't be found or failed on chain. */
async function getTx(signature) {
  const tx = await retrying("Solana RPC getTransaction", async () => {
    const res = await fetch(RPC, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getTransaction", params: [signature, { encoding: "jsonParsed", maxSupportedTransactionVersion: 1, commitment: "confirmed" }] }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = await res.json();
    if (body.error) throw new Error(String(body.error.message ?? "RPC error"));
    return body.result;
  });
  return tx && !tx.meta?.err ? tx : null;
}

/** The wallet's net change per mint in one transaction (positive = received). Native and wrapped SOL both count as SOL; the network fee (priority fee included) is added back. */
function chainDeltas(tx) {
  const d = new Map();
  const add = (mint, v) => d.set(mint, (d.get(mint) ?? 0) + v);
  const keys = tx.transaction.message.accountKeys.map((k) => (typeof k === "string" ? k : k.pubkey));
  const i = keys.indexOf(WALLET);
  if (i >= 0) add(WSOL, (tx.meta.postBalances[i] - tx.meta.preBalances[i] + (i === 0 ? tx.meta.fee : 0)) / 1e9);
  const tokens = (list, sign) => {
    for (const b of list ?? []) if (b.owner === WALLET) add(b.mint, sign * Number(b.uiTokenAmount.uiAmountString ?? 0));
  };
  tokens(tx.meta.postTokenBalances, 1);
  tokens(tx.meta.preTokenBalances, -1);
  return d;
}

/**
 * Where the SOL that isn't the trade went, from the transaction's own instructions (lamports): SOL or
 * wrapped SOL the wallet sent to someone else, by size, and rent put into (or back out of) its token
 * accounts. Transfers into the wallet's own accounts (wrapping SOL) and the trade itself are skipped.
 */
function solAround(tx, tradeLamports) {
  const keys = tx.transaction.message.accountKeys.map((k) => (typeof k === "string" ? k : k.pubkey));
  const own = new Set([WALLET]);
  const mintOf = new Map();
  for (const b of [...(tx.meta.preTokenBalances ?? []), ...(tx.meta.postTokenBalances ?? [])]) {
    mintOf.set(keys[b.accountIndex], b.mint);
    if (b.owner === WALLET) own.add(keys[b.accountIndex]);
  }
  const ixs = [...tx.transaction.message.instructions, ...(tx.meta.innerInstructions ?? []).flatMap((g) => g.instructions)];
  for (const ix of ixs) {
    const info = ix.parsed?.info;
    if (!info?.account) continue;
    if (info.mint) mintOf.set(info.account, info.mint);
    if (info.owner === WALLET || info.wallet === WALLET) own.add(info.account); // token accounts it opens (or closes) for itself
  }
  const out = { onePct: 0, flat: 0, other: 0, rent: 0 };
  for (const ix of ixs) {
    const p = ix.parsed;
    if (!p?.info) continue;
    let lamports;
    if (ix.program === "system" && (p.type === "transfer" || p.type === "transferWithSeed") && p.info.source === WALLET) lamports = Number(p.info.lamports);
    else if (ix.program === "spl-token" && (p.type === "transfer" || p.type === "transferChecked") && p.info.authority === WALLET && (p.info.mint ?? mintOf.get(p.info.source) ?? WSOL) === WSOL)
      lamports = Number(p.info.amount ?? p.info.tokenAmount?.amount ?? 0);
    else continue;
    if (own.has(p.info.destination) || Math.abs(lamports - tradeLamports) <= tradeLamports * 0.03) continue;
    if (lamports >= 4_900_000 && lamports <= 5_100_000) out.flat += lamports;
    else if (lamports >= tradeLamports * 0.009 && lamports <= tradeLamports * 0.0105) out.onePct += lamports;
    else out.other += lamports;
  }
  // Rent: what the wallet's token accounts gained beyond the wrapped SOL they hold.
  const held = new Map();
  for (const [list, j] of [[tx.meta.preTokenBalances, 1], [tx.meta.postTokenBalances, 2]])
    for (const b of list ?? [])
      if (b.owner === WALLET) {
        const e = held.get(b.accountIndex) ?? [b.mint, 0, 0];
        e[j] = Number(b.uiTokenAmount.amount);
        held.set(b.accountIndex, e);
      }
  for (const [i, [mint, pre, post]] of held) out.rent += tx.meta.postBalances[i] - tx.meta.preBalances[i] - (mint === WSOL ? post - pre : 0);
  return out;
}

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : NaN;
};
const pct = (x) => `${(x * 100).toFixed(2)}%`;

const to = Date.now();
const from = to - DAYS * 86_400_000;
const all = await trades(from, to);
const byTx = new Map();
for (const t of all) byTx.set(t.attributes.tx_hash, [...(byTx.get(t.attributes.tx_hash) ?? []), t]);
const single = [...byTx.values()].filter((ts) => ts.length === 1).map((ts) => ts[0]);
const random = mulberry32(SEED);
const sample = single
  .map((t) => [random(), t])
  .sort((a, b) => a[0] - b[0])
  .slice(0, COUNT)
  .map(([, t]) => t);

console.log(`wallet ${WALLET}, ${minute(from)} to ${minute(to)} UTC, RPC: ${rpcName}`);
console.log(`Coingecko listed ${all.length} trades in ${byTx.size} transactions; ${single.length} have a single trade. Checking ${sample.length} of them (seed ${SEED}).\n`);

let tokenSides = 0;
let tokenExact = 0;
const solGaps = [];
const misses = [];
let unreadable = 0;
const around = { onePct: 0, flat: 0, other: 0, rent: 0 };
let withOnePct = 0;
let withFlat = 0;
let gapLamports = 0;
let tradedLamports = 0;
for (const t of sample) {
  const a = t.attributes;
  const tx = await getTx(a.tx_hash);
  if (!tx) {
    unreadable++;
    continue;
  }
  const d = chainDeltas(tx);
  // What left the wallet (from) and what arrived (to), as Coingecko has it and as the chain does.
  for (const [mint, feed, chain] of [
    [a.from_token_address, Number(a.from_token_amount), -(d.get(a.from_token_address) ?? 0)],
    [a.to_token_address, Number(a.to_token_amount), d.get(a.to_token_address) ?? 0],
  ]) {
    if (mint === WSOL) {
      // SOL paid out is the trade plus whatever else the transaction sends; SOL received is the trade minus it.
      const gap = mint === a.from_token_address ? (chain - feed) / feed : (feed - chain) / feed;
      solGaps.push(gap);
      const x = solAround(tx, Math.round(feed * 1e9));
      for (const k of Object.keys(around)) around[k] += x[k];
      if (x.onePct) withOnePct++;
      if (x.flat) withFlat++;
      gapLamports += Math.round(gap * feed * 1e9);
      tradedLamports += Math.round(feed * 1e9);
    } else {
      tokenSides++;
      const exact = Math.abs(chain - feed) <= Math.max(1e-9, Math.abs(feed) * 1e-9);
      if (exact) tokenExact++;
      else misses.push(`${short(a.tx_hash)} ${short(mint)}: Coingecko ${feed}, chain ${chain}`);
    }
  }
}

console.log(`Token amounts (non-SOL sides): ${tokenExact} of ${tokenSides} match the chain exactly.`);
if (misses.length) console.log(`  differ:\n  ${misses.join("\n  ")}`);
if (solGaps.length) {
  const n = solGaps.length;
  const sol = (lamports) => (lamports / 1e9).toFixed(3);
  console.log(
    `SOL sides: ${n}. The wallet came out a median ${pct(median(solGaps))} worse in SOL than the trade itself (min ${pct(Math.min(...solGaps))}, max ${pct(Math.max(...solGaps))}). The network fee, priority fee included, is added back first, so none of this is network fees.`,
  );
  console.log(`Where the difference went (${sol(gapLamports)} SOL in all, on ${sol(tradedLamports)} SOL traded), from each transaction's own instructions:`);
  console.log(`  ${sol(around.onePct)} SOL  sent to other addresses as about 1% of the trade (in ${withOnePct} of ${n})`);
  console.log(`  ${sol(around.flat)} SOL  sent to other addresses as a flat 0.005 SOL (in ${withFlat} of ${n})`);
  console.log(`  ${sol(around.other)} SOL  other SOL sent out (an exchange's own fees, for example)`);
  console.log(`  ${sol(around.rent)} SOL  rent for new token accounts (paid back when they're closed)`);
  console.log(`  ${sol(gapLamports - around.onePct - around.flat - around.other - around.rent)} SOL  not traced to a transfer from the wallet`);
}
if (unreadable) console.log(`${unreadable} transactions couldn't be read or failed on chain, and were skipped.`);
