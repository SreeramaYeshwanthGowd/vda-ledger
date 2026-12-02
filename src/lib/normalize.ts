import type { Swap, SwapFlag } from "./tax";

/** One row from Coingecko's /onchain/networks/solana/wallets/{address}/trades. */
export interface WalletTrade {
  id: string;
  attributes: {
    pool_address?: string;
    pool_dex: string;
    block_timestamp: string;
    tx_hash: string;
    kind: string;
    from_token_address: string;
    to_token_address: string;
    from_token_amount: string;
    to_token_amount: string;
    price_from_in_usd: string | null;
    price_to_in_usd: string | null;
    volume_in_usd: string | null;
    is_anomalous?: boolean;
  };
}

export const WSOL = "So11111111111111111111111111111111111111112";
export const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const USDT = "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB";
/** Deep, well-priced markets: when the two sides of a swap disagree, trust these. */
const RELIABLE = new Set([WSOL, USDC, USDT]);
const STABLE = new Set([USDC, USDT]);
/** If what you gave and what you got differ in USD value by more than this factor, one price is wrong. */
const MISMATCH = 3;

const short = (mint: string) => `${mint.slice(0, 4)}…${mint.slice(-4)}`;
const num = (s: string | null | undefined) => {
  const v = s == null ? 0 : Number(s);
  return Number.isFinite(v) ? v : 0;
};

interface Net {
  delta: number; // wallet's net change of this token in the transaction
  gross: number; // largest amount seen in any leg, to judge what counts as zero
  priceSum: number; // amount-weighted USD price
  priceWeight: number;
}

export interface NormalizeStats {
  anomalous: number;
  repriced: number;
  duplicates: number;
  /** transactions where nothing was clearly given up or received (e.g. a round trip) */
  unmatched: number;
  /** transactions whose tokens and amounts were taken from the chain instead of the feed */
  onchain: number;
}

/** Transactions whose feed legs look broken: several tokens on one side, or sides that disagree >3x. Worth checking on chain. */
export function suspectTxs(swaps: Swap[]): string[] {
  const by = new Map<string, Swap[]>();
  for (const s of swaps) by.set(s.txHash, [...(by.get(s.txHash) ?? []), s]);
  return [...by]
    .filter(([, g]) => new Set(g.map((s) => s.sold.mint)).size > 1 || new Set(g.map((s) => s.bought.mint)).size > 1 || g.some((s) => s.flags?.includes("repriced")))
    .map(([tx]) => tx);
}

// Raw trades -> the swaps the wallet actually made, one transaction at a time:
// 1. drop duplicate rows (same pool/tokens/amounts, different id)
// 2. net each token, so SOL -> USDC -> BONK (or a route split over two pools) becomes SOL -> BONK
// 3. value it by the most trustworthy side: USDC/USDT, then SOL, then what was received.
//    If the two sides disagree by >3x, flag it
// `chain`: for transactions already checked on Solana, the wallet's real balance change per mint.
// It decides which tokens were sold and bought, and how much; the feed still supplies prices.
export function toSwaps(
  wallet: string,
  trades: WalletTrade[],
  symbols: Map<string, string>,
  chain?: Map<string, Map<string, number>>,
): { swaps: Swap[]; stats: NormalizeStats } {
  const stats: NormalizeStats = { anomalous: 0, repriced: 0, duplicates: 0, unmatched: 0, onchain: 0 };
  const byTx = new Map<string, WalletTrade[]>();
  for (const t of trades) {
    const g = byTx.get(t.attributes.tx_hash) ?? [];
    g.push(t);
    byTx.set(t.attributes.tx_hash, g);
  }
  const sym = (m: string) => symbols.get(m) ?? short(m);
  const swaps: Swap[] = [];
  // SOL prices seen anywhere in the history, for a checked transaction whose SOL leg the feed missed.
  const solPrices: [number, number][] = [];
  for (const t of trades) {
    const a = t.attributes;
    const ms = Date.parse(a.block_timestamp);
    if (a.from_token_address === WSOL && num(a.price_from_in_usd) > 0) solPrices.push([ms, num(a.price_from_in_usd)]);
    if (a.to_token_address === WSOL && num(a.price_to_in_usd) > 0) solPrices.push([ms, num(a.price_to_in_usd)]);
  }
  const solNear = (ms: number) => solPrices.reduce((best, p) => (!best || Math.abs(p[0] - ms) < Math.abs(best[0] - ms) ? p : best), null as [number, number] | null)?.[1] ?? 0;

  for (const [tx, group] of byTx) {
    const seen = new Set<string>();
    const legs = group.filter((t) => {
      const a = t.attributes;
      const key = [a.pool_address ?? a.pool_dex, a.from_token_address, a.to_token_address, a.from_token_amount, a.to_token_amount].join("|");
      if (seen.has(key) || seen.has(t.id)) {
        stats.duplicates++;
        return false;
      }
      seen.add(key);
      seen.add(t.id);
      return true;
    });

    const net = new Map<string, Net>();
    const touch = (mint: string, change: number, price: number) => {
      const n = net.get(mint) ?? { delta: 0, gross: 0, priceSum: 0, priceWeight: 0 };
      n.delta += change;
      n.gross = Math.max(n.gross, Math.abs(change));
      if (price > 0) {
        n.priceSum += price * Math.abs(change);
        n.priceWeight += Math.abs(change);
      }
      net.set(mint, n);
    };
    let anomalous = false;
    for (const l of legs) {
      const a = l.attributes;
      touch(a.from_token_address, -num(a.from_token_amount), num(a.price_from_in_usd));
      touch(a.to_token_address, num(a.to_token_amount), num(a.price_to_in_usd));
      anomalous ||= !!a.is_anomalous;
    }

    const price = (n: Net) => (n.priceWeight > 0 ? n.priceSum / n.priceWeight : 0);
    const isZero = (n: Net) => Math.abs(n.delta) <= 1e-6 * Math.max(n.gross, 1e-12);
    let sold = [...net.entries()].filter(([, n]) => !isZero(n) && n.delta < 0).map(([mint, n]) => ({ mint, amount: -n.delta, usd: -n.delta * price(n), price: price(n) }));
    let bought = [...net.entries()].filter(([, n]) => !isZero(n) && n.delta > 0).map(([mint, n]) => ({ mint, amount: n.delta, usd: n.delta * price(n), price: price(n) }));
    // Trust the chain over the feed for what moved; keep the feed's prices where it has them.
    const onChain = chain?.get(tx);
    let checked = false;
    if (onChain) {
      const p = (mint: string) => {
        const n = net.get(mint);
        const known = n ? price(n) : 0;
        return known || (mint === WSOL ? solNear(Date.parse(legs[0].attributes.block_timestamp)) : 0);
      };
      const cs = [...onChain].filter(([, d]) => d < 0).map(([mint, d]) => ({ mint, amount: -d, usd: -d * p(mint), price: p(mint) }));
      const cb = [...onChain].filter(([, d]) => d > 0).map(([mint, d]) => ({ mint, amount: d, usd: d * p(mint), price: p(mint) }));
      if (cs.length && cb.length) {
        sold = cs;
        bought = cb;
        checked = true;
        stats.onchain++;
      }
    }
    if (!sold.length || !bought.length) {
      stats.unmatched++;
      continue;
    }

    // A stablecoin is worth about $1 whatever the feed says; a missing or odd price is replaced with $1.
    for (const l of [...sold, ...bought]) {
      if (STABLE.has(l.mint) && !(l.price > 0.8 && l.price < 1.2)) {
        l.price = 1;
        l.usd = l.amount;
      }
    }
    const vSold = sold.reduce((a, s) => a + s.usd, 0);
    const vBought = bought.reduce((a, b) => a + b.usd, 0);
    const flags: SwapFlag[] = [];
    const all = (legs: { mint: string }[], set: Set<string>) => legs.every((l) => set.has(l.mint));
    const mismatch = vSold > 0 && vBought > 0 && Math.max(vSold, vBought) / Math.min(vSold, vBought) > MISMATCH;
    // Value by the side whose price can be trusted most: stablecoins, then SOL, then what was received.
    // Real case: Coingecko missed one leg of a route, leaving "450 USDC -> 0.225 SOL + ZEC"; on chain
    // the wallet got 3.92 SOL (about $450). The stablecoin side had the right value; the lower side didn't.
    let value: number;
    if (all(bought, STABLE) && vBought > 0) value = vBought;
    else if (all(sold, STABLE) && vSold > 0) value = vSold;
    else if (all(bought, RELIABLE) && vBought > 0) value = vBought;
    else if (all(sold, RELIABLE) && vSold > 0) value = vSold;
    else if (mismatch) {
      const soldReliable = sold.some((s) => RELIABLE.has(s.mint));
      const boughtReliable = bought.some((b) => RELIABLE.has(b.mint));
      value = soldReliable && !boughtReliable ? vSold : boughtReliable && !soldReliable ? vBought : Math.min(vSold, vBought);
    } else value = vBought || vSold;
    if (mismatch) {
      flags.push("repriced");
      stats.repriced++;
    }
    if (anomalous) {
      flags.push("anomalous");
      stats.anomalous++;
    }
    if (checked) flags.push("onchain");

    // Usually one token in, one out. If more, split the value by each side's share.
    const shareS = (s: (typeof sold)[number]) => (vSold > 0 ? s.usd / vSold : 1 / sold.length);
    const shareB = (b: (typeof bought)[number]) => (vBought > 0 ? b.usd / vBought : 1 / bought.length);
    const time = legs.map((l) => l.attributes.block_timestamp).sort()[0];
    const dex = [...new Set(legs.map((l) => l.attributes.pool_dex))].join(" + ");
    let k = 0;
    for (const s of sold) {
      for (const b of bought) {
        swaps.push({
          id: `${tx}:${k++}`,
          txHash: tx,
          time,
          wallet,
          dex,
          sold: { mint: s.mint, symbol: sym(s.mint), amount: s.amount * shareB(b), usdPrice: s.price },
          bought: { mint: b.mint, symbol: sym(b.mint), amount: b.amount * shareS(s), usdPrice: b.price },
          valueUsd: value * shareS(s) * shareB(b),
          flags: flags.length ? flags : undefined,
        });
      }
    }
  }
  return { swaps, stats };
}
