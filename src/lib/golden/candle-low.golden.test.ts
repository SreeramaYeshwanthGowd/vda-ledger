import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { computeReport, untracedCostAt, type Estimates, type RateSeries, type Swap } from "../tax";

// Golden fixtures for R1-13 (round-1 lead, Coingecko criterion): an estimate with no purchase or arrival to go on uses
// the lowest price the candles show, the day's low, not the day's close. Derived by hand from the spec, not from the code:
// candle [ts, o=2, h=3, l=1, c=2] → the fallback cost uses 1 and the note says "lowest price".

vi.mock("server-only", () => ({}));
vi.stubEnv("COINGECKO_API_KEY", "test-key");
const cgmod = await import("../coingecko");

const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const MAY1 = Date.parse("2025-05-01T00:00:00Z");
const JUP = { mint: "JUP", symbol: "JUP" };
const USDC = { mint: "USDC", symbol: "USDC" };
const flat: RateSeries = [[Date.parse("2020-01-01"), 80]];
// 10 JUP sold on 1 Jun 2025 for $50: ₹4,000 at ₹80 a dollar. No purchase or arrival in the history.
const sale: Swap = {
  id: "s1",
  txHash: "tx1",
  time: "2025-06-01T00:00:00Z",
  wallet: "W",
  sold: { ...JUP, amount: 10, usdPrice: 5 },
  bought: { ...USDC, amount: 50, usdPrice: 1 },
};

describe("golden: estimates from the candle low (R1-13)", () => {
  it("one onchain candle [ts, o=2, h=3, l=1, c=2] gives the close 2 and the low 1, from one request", async () => {
    const ts = MAY1 / 1000;
    fetchMock.mockResolvedValue(ok({ data: { attributes: { ohlcv_list: [[ts, 2, 3, 1, 2, 1000]] } } }));
    const from = new Date("2025-04-01T00:00:00Z");
    const to = new Date("2025-06-01T00:00:00Z");
    expect(await cgmod.tokenUsdDaily("LOWMINT", from, to)).toEqual([[MAY1, 2]]);
    expect(await cgmod.tokenUsdDailyLows("LOWMINT", from, to)).toEqual([[MAY1, 1]]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("the fallback cost uses the low (₹1), dated that day, and the note says lowest price", () => {
    const estimates: Estimates = {
      lots: [],
      series: { JUP: [[MAY1, 2]] },
      lows: { JUP: [[MAY1, 1]] },
      firstActivity: "2025-04-01T00:00:00Z",
    };
    const r = computeReport([sale], flat, "2025-26", [], estimates);
    const row = r.rows.find((x) => x.mint === "JUP")!;
    // cost 10 × ₹1 = ₹10; income 4,000 − 10 = ₹3,990
    expect(row.costInr).toBe(10);
    expect(row.acquiredOn).toBe("2025-05-01");
    expect(row.incomeInr).toBe(3990);
    expect(row.costSource).toBe("estimate");
    expect(row.costNote).toContain("lowest price");
    expect(row.costNote).not.toContain("close");
  });

  it("a coin with daily prices only (SOL, USDC, USDT: no lows) keeps the lowest daily price", () => {
    const estimates: Estimates = { lots: [], series: { JUP: [[MAY1, 2]] }, firstActivity: "2025-04-01T00:00:00Z" };
    const row = computeReport([sale], flat, "2025-26", [], estimates).rows.find((x) => x.mint === "JUP")!;
    expect(row.costInr).toBe(20);
    expect(row.costNote).toContain("lowest daily price");
  });

  it("what selling now would add uses the same low", () => {
    const estimates: Estimates = { lots: [], series: { JUP: [[MAY1, 2]] }, lows: { JUP: [[MAY1, 1]] }, firstActivity: "2025-04-01T00:00:00Z" };
    expect(untracedCostAt("JUP", [], estimates, Date.parse("2025-06-01T00:00:00Z"))).toBe(1);
  });
});
