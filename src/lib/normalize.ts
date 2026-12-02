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
}

/**
 * Turn raw Coingecko trades into the swaps the wallet actually made.
 *
 * Per transaction:
 *  1. Drop duplicate rows (same pool, tokens and amounts); Coingecko occasionally lists a trade twice.
 *  2. Net every token: a Jupiter route SOL -> USDC -> BONK, or one split across two pools,
 *     leaves USDC at zero, so the swap is simply SOL -> BONK. No token is ever "sold before
 *     it was bought" inside one transaction.
 *  3. Value the swap. Normally that's the market value of what was received. If the two sides
 *     differ by more than 3x, one price is bad: use the SOL/USDC/USDT side, else the lower one,
 *     and flag the swap.
 */
export function toSwaps(wallet: string, trades: WalletTrade[], symbols: Map<string, string>): { swaps: Swap[]; stats: NormalizeStats } {
  const stats: NormalizeStats = { anomalous: 0, repriced: 0, duplicates: 0, unmatched: 0 };
  const byTx = new Map<string, WalletTrade[]>();
  for (const t of trades) {
    const g = byTx.get(t.attributes.tx_hash) ?? [];
    g.push(t);
    byTx.set(t.attributes.tx_hash, g);
  }
  const sym = (m: string) => symbols.get(m) ?? short(m);
  const swaps: Swap[] = [];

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
    const sold = [...net.entries()].filter(([, n]) => !isZero(n) && n.delta < 0).map(([mint, n]) => ({ mint, amount: -n.delta, usd: -n.delta * price(n), price: price(n) }));
    const bought = [...net.entries()].filter(([, n]) => !isZero(n) && n.delta > 0).map(([mint, n]) => ({ mint, amount: n.delta, usd: n.delta * price(n), price: price(n) }));
    if (!sold.length || !bought.length) {
      stats.unmatched++;
      continue;
    }

    const vSold = sold.reduce((a, s) => a + s.usd, 0);
    const vBought = bought.reduce((a, b) => a + b.usd, 0);
    const flags: SwapFlag[] = [];
    let value = vBought || vSold;
    if (vSold > 0 && vBought > 0 && Math.max(vSold, vBought) / Math.min(vSold, vBought) > MISMATCH) {
      const soldReliable = sold.some((s) => RELIABLE.has(s.mint));
      const boughtReliable = bought.some((b) => RELIABLE.has(b.mint));
      value = soldReliable && !boughtReliable ? vSold : boughtReliable && !soldReliable ? vBought : Math.min(vSold, vBought);
      flags.push("repriced");
      stats.repriced++;
    }
    if (anomalous) {
      flags.push("anomalous");
      stats.anomalous++;
    }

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
