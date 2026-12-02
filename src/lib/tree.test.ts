import { describe, expect, it } from "vitest";
import { computeReport, type RateSeries, type Swap } from "./tax";
import { buildTree } from "./tree";

const flat: RateSeries = [[Date.parse("2020-01-01"), 80]];
const leg = (mint: string, amount: number, usdPrice: number) => ({ mint, symbol: mint, amount, usdPrice });
const swap = (id: string, time: string, sold: ReturnType<typeof leg>, bought: ReturnType<typeof leg>): Swap => ({ id, txHash: `tx-${id}`, time, wallet: "W", sold, bought });

describe("buildTree", () => {
  it("rolls lots up into sales and sales up into tokens, with totals that match the report", () => {
    const swaps = [
      swap("a", "2025-04-05T00:00:00Z", leg("USDC", 10, 1), leg("JUP", 10, 1)),
      swap("b", "2025-04-06T00:00:00Z", leg("USDC", 20, 1), leg("JUP", 10, 2)),
      swap("c", "2025-07-01T00:00:00Z", leg("JUP", 15, 3), leg("USDC", 45, 1)), // uses two JUP lots
    ];
    const report = computeReport(swaps, flat, "2025-26", [{ mint: "USDC", inrPerToken: 80 }]);
    const tree = buildTree(report);
    const jup = tree.find((t) => t.mint === "JUP")!;

    expect(jup.level).toBe("token");
    expect(jup.children).toHaveLength(1);
    const sale = jup.children![0];
    expect(sale).toMatchObject({ level: "sale", txHash: "tx-c", amount: 15, considerationInr: 3600, costInr: 1600, incomeInr: 2000 });
    expect(sale.children).toHaveLength(2);
    expect(sale.children!.map((l) => l.acquiredOn)).toEqual(["2025-04-05", "2025-04-06"]);

    const total = tree.reduce((a, t) => a + t.incomeInr, 0);
    expect(total).toBeCloseTo(report.totals.incomeInr, 2);
  });
});
