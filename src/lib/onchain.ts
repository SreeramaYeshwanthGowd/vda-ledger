import { WSOL } from "./normalize";

// Only imported from server code (report-data.ts), which carries the server-only guard.

// What a transaction actually did to a wallet's balances, read from Solana (via Helius's parsed
// transactions API, 100 per call). Used to repair swaps where Coingecko's trade feed missed a
// leg of a route, which shows up as the wrong token being sold.

const API = "https://api.helius.xyz/v0/transactions";
const BATCH = 100;
/** Below this, a SOL change next to a token swap is rent or dust, not part of the trade. */
const SOL_DUST = 0.003;
/** The chain check never holds a report longer than this, whatever Helius does (three 20 s attempts could take 63 s). */
export const CHAIN_DEADLINE_MS = 25_000;

/** mint -> net change for the wallet (positive = received). Native SOL and wrapped SOL are both under WSOL. */
export type Deltas = Map<string, number>;

export interface HeliusTx {
  signature: string;
  fee: number;
  feePayer: string;
  transactionError: unknown;
  accountData: {
    account: string;
    nativeBalanceChange: number;
    tokenBalanceChanges: { userAccount: string; mint: string; rawTokenAmount: { tokenAmount: string; decimals: number } }[];
  }[];
}

// A confirmed transaction never changes, so results can be kept for the life of the instance.
const cache = new Map<string, Deltas | null>();

/** The wallet's balance changes in one parsed transaction, fee added back. Null if it failed on chain. */
export function walletDeltas(tx: HeliusTx, wallet: string): Deltas | null {
  if (tx.transactionError) return null;
  const d: Deltas = new Map();
  const add = (mint: string, v: number) => d.set(mint, (d.get(mint) ?? 0) + v);
  for (const a of tx.accountData) {
    if (a.account === wallet) add(WSOL, a.nativeBalanceChange / 1e9);
    for (const c of a.tokenBalanceChanges) {
      if (c.userAccount === wallet) add(c.mint, Number(c.rawTokenAmount.tokenAmount) / 10 ** c.rawTokenAmount.decimals);
    }
  }
  // The network fee isn't part of the trade.
  if (tx.feePayer === wallet) add(WSOL, tx.fee / 1e9);
  for (const [mint, v] of d) if (v === 0) d.delete(mint);
  const sol = d.get(WSOL);
  if (sol !== undefined && Math.abs(sol) < SOL_DUST && d.size > 1) d.delete(WSOL);
  return d;
}

/**
 * Balance changes for each signature, for one wallet. Returns an empty map when no HELIUS_API_KEY
 * is set; `failed` counts signatures that couldn't be read.
 */
export async function chainDeltas(wallet: string, signatures: string[]): Promise<{ deltas: Map<string, Deltas>; failed: number; enabled: boolean }> {
  const key = process.env.HELIUS_API_KEY;
  const deltas = new Map<string, Deltas>();
  if (!key || !signatures.length) return { deltas, failed: 0, enabled: !!key };

  const todo: string[] = [];
  for (const sig of new Set(signatures)) {
    const hit = cache.get(`${wallet}:${sig}`);
    if (hit === undefined) todo.push(sig);
    else if (hit) deltas.set(sig, hit);
  }

  let failed = 0;
  // Past the deadline the report goes on without the batches still out: they count as not checked (R1-8).
  const stop = new AbortController();
  let closed = false;
  const settled = new Set<number>();
  const batches = Array.from({ length: Math.ceil(todo.length / BATCH) }, (_, i) => todo.slice(i * BATCH, (i + 1) * BATCH));
  const work = Promise.all(
    batches.map(async (batch, b) => {
      const finish = (n: number) => {
        if (closed) return;
        failed += n;
        settled.add(b);
      };
      for (let attempt = 0; attempt < 3 && !closed; attempt++) {
        try {
          const res = await fetch(`${API}?api-key=${key}`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ transactions: batch }),
            cache: "no-store",
            // 100 parsed transactions usually take a few seconds; a hung call is retried instead of holding the report.
            signal: AbortSignal.any([AbortSignal.timeout(20_000), stop.signal]),
          });
          if (res.status === 429 || res.status >= 500) throw new Error(`Helius ${res.status}`);
          if (!res.ok) break;
          const txs = (await res.json()) as HeliusTx[];
          if (closed) return;
          const seen = new Set<string>();
          for (const tx of txs) {
            const d = walletDeltas(tx, wallet);
            cache.set(`${wallet}:${tx.signature}`, d);
            if (d) deltas.set(tx.signature, d);
            seen.add(tx.signature);
          }
          return finish(batch.filter((s) => !seen.has(s)).length);
        } catch {
          await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
        }
      }
      finish(batch.length);
    }),
  );
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([work, new Promise((r) => (timer = setTimeout(r, CHAIN_DEADLINE_MS)))]);
  clearTimeout(timer);
  if (settled.size < batches.length) {
    closed = true;
    stop.abort();
    batches.forEach((batch, b) => {
      if (!settled.has(b)) failed += batch.length;
    });
  }
  return { deltas, failed, enabled: true };
}
