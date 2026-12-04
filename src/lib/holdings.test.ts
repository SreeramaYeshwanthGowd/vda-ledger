import { describe, expect, it } from "vitest";
import { apportion, ifSoldToday } from "./holdings";
import { computeReport, untracedCostAt, type Estimates, type OpenLot, type RateSeries, type Swap } from "./tax";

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

  it("costs what's held beyond any visible purchase the way the report costs a sale of it", () => {
    // 10 JUP bought at ₹50 in a swap; 30 held. The other 20 have no visible purchase: ₹60 each by the report's rule.
    const r = ifSoldToday([lot("JUP", 10, 50)], [{ mint: "JUP", amount: 30 }], { JUP: 1 }, 100, {}, () => 60);
    // 10 at ₹50 against ₹100 = +500; 20 at ₹60 against ₹100 = +800
    expect(r.incomeInr).toBe(1300);
    expect(r.incomeFromUnknownCostInr).toBe(0);
    expect(r.holdings[0]).toMatchObject({ costInr: 500 + 1200, unknownCostAmount: 0, estimatedAmount: 20 });
  });

  it("still counts at ₹0 what has no price to go on", () => {
    const r = ifSoldToday([], [{ mint: "X", amount: 2 }], { X: 1 }, 100, {}, () => null);
    expect(r.incomeFromUnknownCostInr).toBe(200);
    expect(r.holdings[0]).toMatchObject({ unknownCostAmount: 2, estimatedAmount: 0 });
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
    expect(r.lines).toEqual([]);
    expect(r.extraTaxInr).toBe(0);
  });

  it("lists the biggest holdings and adds up the rest on one line, so the lines sum to the totals", () => {
    // Seven tokens worth ₹100 to ₹700 (bought at ₹0.50, so each gains) plus three dust balances worth ₹1-₹3.
    const mints = ["A", "B", "C", "D", "E", "F", "G"];
    const lots = [...mints.map((m) => lot(m, 1, 50)), lot("d1", 1, 0.5), lot("d2", 1, 0.5), lot("d3", 1, 0.5)];
    const balances = [...mints.map((m) => ({ mint: m, amount: 1 })), ...["d1", "d2", "d3"].map((m) => ({ mint: m, amount: 1 }))];
    const prices: Record<string, number> = { d1: 0.01, d2: 0.02, d3: 0.03 };
    mints.forEach((m, i) => (prices[m] = i + 1)); // $1..$7 = ₹100..₹700
    const r = ifSoldToday(lots, balances, prices, 100);
    expect(r.lines).toHaveLength(6); // five tokens, then one line for G's two smaller neighbours and the dust
    expect(r.lines.slice(0, 5).map((l) => l.symbol)).toEqual(["G", "F", "E", "D", "C"]);
    const other = r.lines[5];
    expect(other).toMatchObject({ symbol: null, count: 5, allSmall: false, valueInr: 200 + 100 + 1 + 2 + 3 });
    const sum = (f: (l: (typeof r.lines)[number]) => number) => r.lines.reduce((s, l) => s + f(l), 0);
    expect(sum((l) => l.valueInr)).toBe(r.valueInr);
    expect(sum((l) => l.incomeInr)).toBe(r.incomeInr);
    expect(sum((l) => l.extraTaxInr)).toBe(r.extraTaxInr);
  });

  it("calls a line of nothing but dust small balances", () => {
    const r = ifSoldToday([], [{ mint: "BIG", amount: 1 }, { mint: "d1", amount: 1 }, { mint: "d2", amount: 1 }], { BIG: 10, d1: 0.5, d2: 0.25 }, 100, { BIG: "BIG" });
    expect(r.lines.map((l) => [l.symbol, l.count, l.allSmall, l.valueInr])).toEqual([
      ["BIG", 1, false, 1000],
      [null, 2, true, 75],
    ]);
    expect(r.lines[0].extraTaxInr + r.lines[1].extraTaxInr).toBe(r.extraTaxInr);
  });
});

describe("untracedCostAt", () => {
  const day = (d: string) => Date.parse(`${d}T00:00:00Z`);
  const estimates: Estimates = {
    lots: [],
    series: {
      SOL: [
        [day("2026-04-10"), 9000],
        [day("2026-05-10"), 7000],
        [day("2026-06-10"), 8000],
      ],
    },
    firstActivity: "2026-04-01T00:00:00Z",
  };

  it("uses a typed price, else the lowest market price since the wallet's first activity, else nothing", () => {
    expect(untracedCostAt("SOL", [], estimates, day("2026-07-01"))).toBe(7000);
    expect(untracedCostAt("SOL", [{ mint: "SOL", inrPerToken: 9500, kind: "user" }], estimates, day("2026-07-01"))).toBe(9500);
    expect(untracedCostAt("SOL", [], undefined, day("2026-07-01"))).toBeNull(); // estimates off: ₹0
    expect(untracedCostAt("BONK", [], estimates, day("2026-07-01"))).toBeNull(); // no market price
  });

  it("gives what the report charges for selling such a token", () => {
    // 1 SOL sold on 1 Jul with no purchase in the history.
    const sale: Swap = {
      id: "s",
      txHash: "s",
      time: "2026-07-01T00:00:00Z",
      wallet: "W",
      sold: { mint: "SOL", symbol: "SOL", amount: 1, usdPrice: 100 },
      bought: { mint: "USDC", symbol: "USDC", amount: 100, usdPrice: 1 },
    };
    const report = computeReport([sale], [[day("2026-04-01"), 90]], "2026-27", [], estimates);
    const row = report.rows.find((r) => r.mint === "SOL");
    expect(row?.costInr).toBe(7000);
    expect(untracedCostAt("SOL", [], estimates, Date.parse(sale.time))).toBe(row?.costInr);
  });
});

describe("apportion", () => {
  it("splits a whole-rupee total in proportion, summing to it exactly", () => {
    expect(apportion(10, [1, 1, 1])).toEqual([4, 3, 3]);
    expect(apportion(100, [3, 1])).toEqual([75, 25]);
    const parts = apportion(21257, [57752, 10115, 123, 9]);
    expect(parts.reduce((s, x) => s + x, 0)).toBe(21257);
  });

  it("gives zeros when there is nothing to split", () => {
    expect(apportion(0, [1, 2])).toEqual([0, 0]);
    expect(apportion(5, [0, 0])).toEqual([0, 0]);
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
