import { describe, expect, it } from "vitest";
import { suspectTxs, toSwaps, USDC, WSOL, type WalletTrade } from "./normalize";

let n = 0;
function trade(tx: string, from: string, to: string, fromAmt: number, toAmt: number, pFrom: number, pTo: number, pool = `pool${++n}`): WalletTrade {
  return {
    id: `id${++n}`,
    attributes: {
      pool_address: pool,
      pool_dex: "raydium",
      block_timestamp: "2025-06-01T10:00:00Z",
      tx_hash: tx,
      kind: "buy",
      from_token_address: from,
      to_token_address: to,
      from_token_amount: String(fromAmt),
      to_token_amount: String(toAmt),
      price_from_in_usd: String(pFrom),
      price_to_in_usd: String(pTo),
      volume_in_usd: null,
    },
  };
}

describe("toSwaps", () => {
  it("merges a multi-hop route into one swap", () => {
    const { swaps } = toSwaps("W", [trade("tx1", USDC, "BONK", 150, 1_000_000, 1, 0.00015), trade("tx1", WSOL, USDC, 1, 150, 150, 1)], new Map([[WSOL, "SOL"]]));
    expect(swaps).toHaveLength(1);
    expect(swaps[0].sold).toMatchObject({ mint: WSOL, symbol: "SOL", amount: 1 });
    expect(swaps[0].bought).toMatchObject({ mint: "BONK", amount: 1_000_000 });
    expect(swaps[0].valueUsd).toBeCloseTo(150);
  });

  it("drops a trade Coingecko lists twice under different ids", () => {
    // Real case: JUP fell by 73.05 on chain (40.83 + 32.22); one 40.83 row appeared twice.
    const dup = trade("tx2", "JUP", USDC, 40.825403, 9.954, 0.2438, 1, "zerofi-pool");
    const again = { ...dup, id: "other-id" };
    const second = trade("tx2", "JUP", USDC, 32.220585, 7.856, 0.2438, 1, "zerofi-pool");
    const { swaps, stats } = toSwaps("W", [dup, again, second], new Map());
    expect(stats.duplicates).toBe(1);
    expect(swaps).toHaveLength(1);
    expect(swaps[0].sold.amount).toBeCloseTo(73.045988, 5);
  });

  it("nets a route split across two pools, so nothing is sold before it is bought", () => {
    // Inu -> MET, then MET -> SOL through two pools: the wallet never keeps MET.
    const trades = [
      trade("tx3", "INU", "MET", 1_000_000, 3377, 0.0004, 0.12),
      trade("tx3", "MET", WSOL, 2000, 1.2, 0.12, 200),
      trade("tx3", "MET", WSOL, 1377, 0.83, 0.12, 200),
    ];
    const { swaps } = toSwaps("W", trades, new Map());
    expect(swaps).toHaveLength(1);
    expect(swaps[0].sold).toMatchObject({ mint: "INU", amount: 1_000_000 });
    expect(swaps[0].bought.mint).toBe(WSOL);
    expect(swaps[0].bought.amount).toBeCloseTo(2.03, 6);
  });

  it("values a swap by the SOL side when the other side's price is badly off", () => {
    // Real case: $11.80 of SOL bought "$153.46" of ZINU.
    const { swaps, stats } = toSwaps("W", [trade("tx4", WSOL, "ZINU", 0.059, 5_000_000, 200, 0.0000307)], new Map());
    expect(stats.repriced).toBe(1);
    expect(swaps[0].valueUsd).toBeCloseTo(11.8, 6);
    expect(swaps[0].flags).toContain("repriced");
  });

  it("keeps value when unrelated swaps share a transaction, and flags anomalous trades", () => {
    const a = trade("tx5", WSOL, USDC, 1, 150, 150, 1);
    a.attributes.is_anomalous = true;
    const b = trade("tx5", "JUP", "BONK", 100, 500_000, 0.5, 0.0001);
    const { swaps, stats } = toSwaps("W", [a, b], new Map());
    expect(stats.anomalous).toBe(1);
    const total = swaps.reduce((s, x) => s + (x.valueUsd ?? 0), 0);
    expect(total).toBeCloseTo(200, 6); // 150 received as USDC + 50 received as BONK
    const solSold = swaps.filter((s) => s.sold.mint === WSOL).reduce((s, x) => s + x.sold.amount, 0);
    expect(solSold).toBeCloseTo(1, 9);
  });

  it("values a swap by its stablecoin side, even when both sides look reliable", () => {
    // Real case (tx 3hh1…): one leg missing from the feed left 450 USDC "buying" $51 of SOL and ZEC.
    const trades = [trade("tx7", USDC, WSOL, 225.27, 0.225, 1.0001, 113.4), trade("tx7", USDC, "ZEC", 225.16, 0.017, 1.0001, 1478.6)];
    const { swaps } = toSwaps("W", trades, new Map());
    const total = swaps.reduce((s, x) => s + (x.valueUsd ?? 0), 0);
    expect(total).toBeCloseTo(450.47, 1);
    // Real case (tx 2wsB…): 120.14 USDC for a memecoin the feed priced at $129.33. A dollar is a dollar.
    const { swaps: s2 } = toSwaps("W", [trade("tx8", USDC, "ZINU", 120.142, 17_598_377, 1, 0.00000735)], new Map());
    expect(s2[0].valueUsd).toBeCloseTo(120.142, 3);
  });

  it("treats a stablecoin with a missing price as $1", () => {
    const { swaps } = toSwaps("W", [trade("tx9", "BONK", USDC, 1_000_000, 25, 0, 0)], new Map());
    expect(swaps[0].valueUsd).toBeCloseTo(25, 6);
  });

  it("takes what moved from the chain when the feed missed a leg", () => {
    // Real case (tx 3hh1…): the feed lost the ZINU -> USDC hop, so 450 USDC looked sold. On chain the
    // wallet gave up 31.78M ZINU and received 3.928 SOL; USDC never changed.
    const trades = [
      trade("tx10", USDC, WSOL, 225.27, 0.225, 1, 113.4),
      trade("tx10", USDC, "ZEC", 225.16, 0.017, 1, 1478.6),
      trade("tx10", "ZINU", WSOL, 15_892_078, 0.2, 0.0000134, 113.4),
    ];
    const chain = new Map([["tx10", new Map([["ZINU", -31_784_156.49], [WSOL, 3.928]])]]);
    const before = toSwaps("W", trades, new Map());
    expect(suspectTxs(before.swaps)).toEqual(["tx10"]);
    const { swaps, stats } = toSwaps("W", trades, new Map(), chain);
    expect(stats.onchain).toBe(1);
    expect(swaps).toHaveLength(1);
    expect(swaps[0].sold).toMatchObject({ mint: "ZINU", amount: 31_784_156.49 });
    expect(swaps[0].bought).toMatchObject({ mint: WSOL, amount: 3.928 });
    expect(swaps[0].valueUsd).toBeCloseTo(3.928 * 113.4, 6); // valued by the SOL received
    expect(swaps[0].flags).toContain("onchain");
  });

  it("prices SOL from nearby trades when only the chain shows it", () => {
    const trades = [trade("tx11", "AAA", "BBB", 100, 50, 0, 0), trade("tx12", WSOL, USDC, 1, 150, 150, 1)];
    const chain = new Map([["tx11", new Map([["AAA", -100], [WSOL, 2]])]]);
    const { swaps } = toSwaps("W", trades, new Map(), chain);
    const s = swaps.find((x) => x.txHash === "tx11")!;
    expect(s.bought).toMatchObject({ mint: WSOL, amount: 2 });
    expect(s.valueUsd).toBeCloseTo(300, 6);
  });

  it("skips a round trip where nothing is clearly given up", () => {
    const { swaps, stats } = toSwaps("W", [trade("tx6", WSOL, "X", 1, 10, 150, 15), trade("tx6", "X", WSOL, 10, 1, 15, 150)], new Map());
    expect(swaps).toHaveLength(0);
    expect(stats.unmatched).toBe(1);
  });
});
