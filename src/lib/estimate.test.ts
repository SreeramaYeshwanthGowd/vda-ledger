import { describe, expect, it } from "vitest";
import { planEstimates } from "./estimate";

describe("planEstimates", () => {
  it("uses the first arrival of each token, else the start of the history", () => {
    const arrivals = [
      { mint: "BONK", time: "2025-09-01T00:00:00Z", txHash: "b2" },
      { mint: "BONK", time: "2025-06-01T00:00:00Z", txHash: "b1" },
      { mint: "JUP", time: "2025-07-01T00:00:00Z", txHash: "j1" },
    ];
    const plan = planEstimates(["BONK", "SOL", "JUP"], arrivals, "2025-04-01T00:00:00Z");
    expect(plan).toEqual([
      { mint: "BONK", basis: "arrival", at: "2025-06-01T00:00:00Z", txHash: "b1" },
      { mint: "SOL", basis: "history-start", at: "2025-04-01T00:00:00Z" },
      { mint: "JUP", basis: "arrival", at: "2025-07-01T00:00:00Z", txHash: "j1" },
    ]);
  });
});
