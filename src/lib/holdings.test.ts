import { describe, expect, it } from "vitest";
import { ifSoldToday } from "./holdings";
import { computeReport, type OpenLot, type RateSeries, type Swap } from "./tax";

const lot = (mint: string, amount: number, inrPerToken: number, acquiredOn = "2026-05-01"): OpenLot => ({ mint, symbol: mint, amount, inrPerToken, acquiredOn, source: "fifo" });

describe("ifSoldToday", () => {
  it("matches holdings oldest purchase first and ignores losses between lots", () => {
    // 100 BONK bought at ₹1, then 100 at ₹3. Today BONK is $0.02, which is ₹2 at ₹100 to the dollar.
    const r = ifSoldToday([lot("BONK", 100, 1), lot("BONK", 100, 3, "2026-06-01")], [{ mint: "BONK", amount: 200 }], { BONK: 0.02 }, 100);
    expect(r.valueInr).toBe(400);
    // first lot: 200 - 100 = +100; second lot: 200 - 300 = -100, which doesn't count
    expect(r.incomeInr).toBe(100);
    expect(r.extraTaxInr).toBe(30 + 1); // 30% of 100, plus 4% cess of 30 (1.2, rounded)
    expect(r.holdings[0].costInr).toBe(400);
  });

  it("counts tokens held beyond any visible purchase as free", () => {
    const r = ifSoldToday([lot("JUP", 10, 50)], [{ mint: "JUP", amount: 30 }], { JUP: 1 }, 100);
    // 10 matched at ₹50 against ₹100 each = +500; 20 unknown = +2000
    expect(r.incomeInr).toBe(2500);
    expect(r.incomeFromUnknownCostInr).toBe(2000);
    expect(r.holdings[0].unknownCostAmount).toBe(20);
  });

  it("only uses the purchases needed for what is still held", () => {
    // Some of the lot was sent away: the wallet holds 5 of 10.
    const r = ifSoldToday([lot("JUP", 10, 50)], [{ mint: "JUP", amount: 5 }], { JUP: 1 }, 100);
    expect(r.holdings[0].costInr).toBe(250);
    expect(r.incomeInr).toBe(250);
  });

  it("skips tokens with no price and empty balances", () => {
    const r = ifSoldToday([], [{ mint: "X", amount: 5 }, { mint: "Y", amount: 0 }], { Y: 1 }, 100);
    expect(r.holdings).toEqual([]);
    expect(r.extraTaxInr).toBe(0);
  });
});

describe("computeReport openLots", () => {
  const rates: RateSeries = [[Date.parse("2026-04-01T00:00:00Z"), 100]];
  const sw = (id: string, time: string, sold: [string, number, number], bought: [string, number, number]): Swap => ({
    id,
    txHash: id,
    time,
    wallet: "W",
    sold: { mint: sold[0], symbol: sold[0], amount: sold[1], usdPrice: sold[2] },
    bought: { mint: bought[0], symbol: bought[0], amount: bought[1], usdPrice: bought[2] },
  });

  it("leaves what wasn't sold, at its purchase price", () => {
    const report = computeReport(
      [sw("a", "2026-05-01T00:00:00Z", ["USDC", 100, 1], ["BONK", 1000, 0.1]), sw("b", "2026-06-01T00:00:00Z", ["BONK", 400, 0.2], ["USDC", 80, 1])],
      rates,
      "2026-27",
    );
    const bonk = report.openLots.filter((l) => l.mint === "BONK");
    expect(bonk).toHaveLength(1);
    expect(bonk[0].amount).toBeCloseTo(600);
    expect(bonk[0].inrPerToken).toBeCloseTo(10); // ₹10,000 for 1,000 BONK
    expect(report.openLots.find((l) => l.mint === "USDC")?.amount).toBeCloseTo(80);
  });
});
