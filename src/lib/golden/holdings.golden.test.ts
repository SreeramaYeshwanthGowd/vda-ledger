import { describe, expect, it } from "vitest";
import { allHeldUntraced, ifSoldToday, liquidityNote } from "../holdings";
import type { OpenLot } from "../tax";

// Golden fixtures for "if you sold everything today". 1 USD = ₹80. Expected values by hand.

const lot = (mint: string, amount: number, inrPerToken: number): OpenLot => ({ mint, symbol: mint, amount, inrPerToken, acquiredOn: "2026-05-01", source: "fifo" });

describe("golden: if sold today", () => {
  it("matches the open purchase first, and counts what's held beyond it at ₹0 cost", () => {
    // 15 JUP at $2 = ₹160 each, worth ₹2,400. 10 bought at ₹100: gain 600. 5 with no purchase: gain 800 at ₹0 cost.
    // Gains 1,400; tax round(420) = 420, cess round(16.8) = 17: ₹437.
    const r = ifSoldToday([lot("JUP", 10, 100)], [{ mint: "JUP", amount: 15 }], { JUP: 2 }, 80);
    expect(r.holdings).toEqual([{ mint: "JUP", symbol: "JUP", amount: 15, valueInr: 2400, costInr: 1000, incomeInr: 1400, unknownCostAmount: 5, estimatedAmount: 0 }]);
    expect(r).toMatchObject({ valueInr: 2400, incomeInr: 1400, incomeFromUnknownCostInr: 800, extraTaxInr: 437 });
  });

  it("costs what's held beyond every purchase like a sale of it would be (typed or estimated price)", () => {
    // The 5 untraced JUP at ₹120: cost 600, gain 5 x 40 = 200. Gains 800; tax 240 + round(9.6) = 250.
    const r = ifSoldToday([lot("JUP", 10, 100)], [{ mint: "JUP", amount: 15 }], { JUP: 2 }, 80, {}, (m) => (m === "JUP" ? 120 : null));
    expect(r.holdings[0]).toMatchObject({ costInr: 1600, incomeInr: 800, unknownCostAmount: 0, estimatedAmount: 5 });
    expect(r).toMatchObject({ incomeInr: 800, incomeFromUnknownCostInr: 0, extraTaxInr: 250 });
  });

  it("flags a holding the market can't absorb at today's price (F8)", () => {
    // Worth ₹2,21,107; the token's pools hold $500 in all, ₹45,000 at ₹90/USD: selling it would move the price a lot.
    // R1-6: the note says the share of the market and what a sale would do, not just a reserve figure (which read as reassurance).
    expect(liquidityNote(221107, 500, 90)).toBe("worth more than this token's whole market (about ₹45,000); a sale this size would move the price");
    // $10,00,000 of reserves (₹9 crore): no note. From 5% of the reserves the note shows: on a constant-product pool,
    // selling a share s of its total reserves fetches 2s/(1+2s) less than today's price, about 9% at s = 5%.
    expect(liquidityNote(221107, 1_000_000, 90)).toBeNull();
    expect(liquidityNote(4500, 1000, 90)).toBe("about 5% of this token's market; a sale this size would move the price");
    expect(liquidityNote(4499, 1000, 90)).toBeNull();
    // No reserve figure: say nothing rather than guess.
    expect(liquidityNote(221107, undefined, 90)).toBeNull();
  });

  it("says 'what you hold came in without a swap' only when all of it did (GB-6)", () => {
    // WAR: 1,000 bought by swap at ₹300, now ₹200 each: worth ₹2,00,000, no gain. DUST: 1 token worth ₹50, no purchase seen.
    // Every rupee of gain is from DUST, but nearly all of the value was bought by swap: not "all untraced".
    const mixed = ifSoldToday([lot("WAR", 1000, 300)], [{ mint: "WAR", amount: 1000 }, { mint: "DUST", amount: 1 }], { WAR: 2.5, DUST: 0.625 }, 80);
    expect(mixed).toMatchObject({ valueInr: 200050, incomeInr: 50, incomeFromUnknownCostInr: 50 });
    expect(allHeldUntraced(mixed)).toBe(false);
    const onlyDust = ifSoldToday([], [{ mint: "DUST", amount: 1 }], { DUST: 0.625 }, 80);
    expect(allHeldUntraced(onlyDust)).toBe(true);
  });

  it("lists the five biggest holdings worth ₹100 or more, puts the rest on one line, and the lines add up to the totals", () => {
    // No purchases visible, so each gain is the whole value. Total 76,790; tax round(23,037) + round(921.48) = 23,958,
    // split by largest remainder: 15,600 + 6,240 + 1,560 + 312 + 156 + 90.
    const values: Record<string, number> = { A: 50000, B: 20000, C: 5000, D: 1000, E: 500, F: 200, G: 50, H: 40 };
    const r = ifSoldToday(
      [],
      Object.keys(values).map((mint) => ({ mint, amount: 1 })),
      Object.fromEntries(Object.entries(values).map(([m, v]) => [m, v / 80])),
      80,
      Object.fromEntries(Object.keys(values).map((m) => [m, m])),
    );
    expect(r.lines).toEqual([
      { symbol: "A", mint: "A", count: 1, allSmall: false, valueInr: 50000, incomeInr: 50000, extraTaxInr: 15600 },
      { symbol: "B", mint: "B", count: 1, allSmall: false, valueInr: 20000, incomeInr: 20000, extraTaxInr: 6240 },
      { symbol: "C", mint: "C", count: 1, allSmall: false, valueInr: 5000, incomeInr: 5000, extraTaxInr: 1560 },
      { symbol: "D", mint: "D", count: 1, allSmall: false, valueInr: 1000, incomeInr: 1000, extraTaxInr: 312 },
      { symbol: "E", mint: "E", count: 1, allSmall: false, valueInr: 500, incomeInr: 500, extraTaxInr: 156 },
      { symbol: null, mint: null, count: 3, allSmall: false, valueInr: 290, incomeInr: 290, extraTaxInr: 90 },
    ]);
    expect(r).toMatchObject({ valueInr: 76790, incomeInr: 76790, extraTaxInr: 23958 });
  });
});
