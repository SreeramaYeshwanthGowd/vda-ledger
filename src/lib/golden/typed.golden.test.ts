import { describe, expect, it } from "vitest";
import { looksLikeTotal, perTokenFrom, shownValue } from "../typed";
import { computeReport, type RateSeries, type Swap } from "../tax";

// Golden fixtures for a purchase price the user types (F1): by total or per token, and a check that
// stops a per-token slip (₹5 per token for a million tokens) from silently making a huge loss.

const leg = (mint: string, amount: number, usdPrice: number) => ({ mint, symbol: mint, amount, usdPrice });
// 10,00,000 TOK sold for $12.50 = ₹1,000 at ₹80/USD, with no purchase in the history.
const sale: Swap = { id: "s", txHash: "s", time: "2026-06-01T00:00:00Z", wallet: "W", sold: leg("TOK", 1_000_000, 0.0000125), bought: leg("USDC", 12.5, 1) };
const rates: RateSeries = [[0, 80]];

describe("golden: typed purchase price (F1)", () => {
  it("a total of ₹800 for the 10,00,000 sold: cost ₹800, income ₹200, tax ₹62.40", () => {
    const perToken = perTokenFrom(800, "total", 1_000_000);
    expect(perToken).toBeCloseTo(0.0008, 12);
    const r = computeReport([sale], rates, "2026-27", [{ mint: "TOK", inrPerToken: perToken }]);
    expect(r.rows[0]).toMatchObject({ costInr: 800, considerationInr: 1000, incomeInr: 200, costSource: "manual" });
    expect(r.totals).toMatchObject({ incomeInr: 200, taxInr: 60, cessInr: 2.4, totalTaxInr: 62.4 });
  });

  it("per token is taken as typed", () => {
    expect(perTokenFrom(0.0008, "token", 1_000_000)).toBe(0.0008);
  });

  it("₹5 per token (₹50,00,000 for tokens that sold for ₹1,000) asks 'did you mean the total?'", () => {
    expect(looksLikeTotal(5, 1_000_000, 1000)).toBe(true);
  });

  it("asks only when the cost is over 100 times the sale: a 99% loss is a real memecoin outcome", () => {
    expect(looksLikeTotal(0.09, 1_000_000, 1000)).toBe(false); // ₹90,000 for ₹1,000
    expect(looksLikeTotal(0.1, 1_000_000, 1000)).toBe(false); // ₹1,00,000: exactly 100x
    expect(looksLikeTotal(0.11, 1_000_000, 1000)).toBe(true); // ₹1,10,000
    expect(looksLikeTotal(0.5, 10, 0)).toBe(false); // ₹5 for tokens that sold for ₹0: under ₹100, not worth asking
  });

  it("the box shows the stored per-token price in the unit picked", () => {
    expect(shownValue(0.0008, "token", 1_000_000)).toBe(0.0008);
    expect(shownValue(0.0008, "total", 1_000_000)).toBeCloseTo(800, 9);
    expect(shownValue(undefined, "total", 1_000_000)).toBeNull();
  });
});
