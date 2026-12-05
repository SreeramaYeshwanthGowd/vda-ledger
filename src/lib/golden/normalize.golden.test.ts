import { describe, expect, it } from "vitest";
import golden from "./normalize.golden.json";
import { suspectTxs, toSwaps, USDC, WSOL, type WalletTrade } from "../normalize";

// Golden fixtures for turning Coingecko's wallet trades into swaps: duplicates, routes, broken legs.

type Row = [string, string, string, number, number, number, number, string];
interface Case {
  id: string;
  why: string;
  trades: Row[];
  chain?: Record<string, Record<string, number>>;
  suspect?: string[];
  swaps: { sold: [string, number]; bought: [string, number]; valueUsd: number; flags?: string[] }[];
  stats?: Record<string, number>;
}

const MINT: Record<string, string> = { SOL: WSOL, USDC };
const mint = (s: string) => MINT[s] ?? s;
const name = (m: string) => Object.entries(MINT).find(([, v]) => v === m)?.[0] ?? m;

function trades(rows: Row[]): WalletTrade[] {
  return rows.map(([tx, from, to, fromAmt, toAmt, pFrom, pTo, pool], i) => ({
    id: `${tx}-${i}`,
    attributes: {
      pool_address: pool,
      pool_dex: "dex",
      block_timestamp: "2025-06-01T10:00:00Z",
      tx_hash: tx,
      kind: "buy",
      from_token_address: mint(from),
      to_token_address: mint(to),
      from_token_amount: String(fromAmt),
      to_token_amount: String(toAmt),
      price_from_in_usd: String(pFrom),
      price_to_in_usd: String(pTo),
      volume_in_usd: null,
    },
  }));
}

describe("golden: normalize", () => {
  for (const c of golden.cases as unknown as Case[]) {
    it(c.id, () => {
      const t = trades(c.trades);
      const chain = c.chain ? new Map(Object.entries(c.chain).map(([tx, d]) => [tx, new Map(Object.entries(d).map(([m, v]) => [mint(m), v]))])) : undefined;
      if (c.suspect) expect(suspectTxs(toSwaps("W", t, new Map()).swaps)).toEqual(c.suspect);
      const { swaps, stats } = toSwaps("W", t, new Map(), chain);
      expect(swaps).toHaveLength(c.swaps.length);
      c.swaps.forEach((want, i) => {
        const s = swaps[i];
        expect(name(s.sold.mint)).toBe(want.sold[0]);
        expect(s.sold.amount).toBeCloseTo(want.sold[1], 6);
        expect(name(s.bought.mint)).toBe(want.bought[0]);
        expect(s.bought.amount).toBeCloseTo(want.bought[1], 6);
        expect(s.valueUsd).toBeCloseTo(want.valueUsd, 4);
        expect(s.flags ?? []).toEqual(want.flags ?? []);
      });
      if (c.stats) expect(stats).toMatchObject(c.stats);
    });
  }
});
