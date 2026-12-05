import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { computeReport, type Estimates, type RateSeries, type Swap } from "../tax";
import type { WalletTransfer } from "../coingecko";

// Golden fixtures for R1-13, second half (Coingecko judge, round 1, item 4): a token that arrived by transfer is priced
// from the hourly candle of the hour it arrived, not the day's close, so "priced at the moment" holds for estimates too.
// Bounded: one ohlcv/hour call covers up to 1,000 hours of a token's arrivals, and a report makes at most
// HOURLY_CALLS_MAX of them; anything past that, or an hour with no candle, keeps the day's close. Values by hand:
// $1 = ₹80; daily candle on 1 May closes at $5 (₹400); hourly candles 10:00Z close $3 (₹240), 11:00Z close $4 (₹320).

vi.mock("server-only", () => ({}));
vi.stubEnv("COINGECKO_API_KEY", "test-key");
const { loadEstimates, HOURLY_CALLS_MAX } = await import("../report-data");

const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
const s = (iso: string) => Date.parse(iso) / 1000;
const candles = (list: [string, number][]) => ok({ data: { attributes: { ohlcv_list: list.map(([iso, c]) => [s(iso), c, c, c, c, 1]) } } });

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn(async (url: string) => {
    if (url.includes("market_chart")) return ok({ prices: [[Date.parse("2025-03-01T00:00:00Z"), 80]] });
    if (url.includes("/ohlcv/day")) return candles([["2025-05-01T00:00:00Z", 5]]);
    if (url.includes("HOURA") && url.includes("/ohlcv/hour"))
      return candles([
        ["2025-05-01T10:00:00Z", 3],
        ["2025-05-01T11:00:00Z", 4],
        ["2025-05-06T09:00:00Z", 6],
      ]);
    if (url.includes("/ohlcv/hour")) return candles([]);
    throw new Error(`unexpected ${url}`);
  });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const arrival = (mint: string, time: string, amount = 10): WalletTransfer => ({
  attributes: { tx_hash: `tx-${mint}-${time}`, token_address: mint, amount: String(amount), block_timestamp: time, direction: "in", from_address: "SOMEONE" },
});
const from = new Date("2025-04-01T00:00:00Z");
const to = new Date("2025-06-01T00:00:00Z");

describe("golden: transfers in priced at the arrival hour (R1-13)", () => {
  it("an arrival at 10:30Z on 1 May costs the 10:00Z candle's close, ₹240, not the day's ₹400", async () => {
    const est = await loadEstimates(["W"], ["HOURA"], from, to, from, Promise.resolve([arrival("HOURA", "2025-05-01T10:30:00Z")]));
    expect(est.lots).toHaveLength(1);
    expect(est.lots[0].inrPerToken).toBe(240);
    expect(est.lots[0].hourly).toBe(true);
  });

  it("two arrivals five days apart share one hourly call (it covers 1,000 hours)", async () => {
    const est = await loadEstimates(
      ["W"],
      ["HOURA"],
      from,
      to,
      from,
      Promise.resolve([arrival("HOURA", "2025-05-01T10:30:00Z"), arrival("HOURA", "2025-05-06T09:59:00Z")]),
    );
    expect(est.lots.map((l) => l.inrPerToken)).toEqual([240, 480]);
    expect(fetchMock.mock.calls.filter(([u]) => String(u).includes("/ohlcv/hour"))).toHaveLength(1);
  });

  it("no candle in the arrival's hours: the day's close (₹400), not marked hourly", async () => {
    const est = await loadEstimates(["W"], ["HOURB"], from, to, from, Promise.resolve([arrival("HOURB", "2025-05-01T10:30:00Z")]));
    expect(est.lots[0].inrPerToken).toBe(400);
    expect(est.lots[0].hourly).toBeFalsy();
  });

  it(`at most ${"HOURLY_CALLS_MAX"} hourly calls per report; the rest keep the day's close`, async () => {
    const mints = Array.from({ length: HOURLY_CALLS_MAX + 3 }, (_, i) => `HOURC${i}`);
    const est = await loadEstimates(["W"], mints, from, to, from, Promise.resolve(mints.map((m) => arrival(m, "2025-05-01T10:30:00Z"))));
    expect(fetchMock.mock.calls.filter(([u]) => String(u).includes("/ohlcv/hour"))).toHaveLength(HOURLY_CALLS_MAX);
    expect(est.lots).toHaveLength(HOURLY_CALLS_MAX + 3);
  });

  it("the lot's note names the hour it arrived", () => {
    const JUP = { mint: "JUP", symbol: "JUP" };
    const USDC = { mint: "USDC", symbol: "USDC" };
    const flat: RateSeries = [[Date.parse("2020-01-01"), 80]];
    const sale: Swap = { id: "s1", txHash: "tx1", time: "2025-06-01T00:00:00Z", wallet: "W", sold: { ...JUP, amount: 10, usdPrice: 5 }, bought: { ...USDC, amount: 50, usdPrice: 1 } };
    const estimates: Estimates = {
      lots: [{ mint: "JUP", time: "2025-05-01T10:30:00Z", amount: 10, inrPerToken: 240, hourly: true }],
      series: {},
      firstActivity: "2025-04-01T00:00:00Z",
    };
    const row = computeReport([sale], flat, "2025-26", [], estimates).rows.find((r) => r.mint === "JUP")!;
    // cost 10 × ₹240 = ₹2,400; income 4,000 − 2,400 = ₹1,600
    expect(row.costInr).toBe(2400);
    expect(row.incomeInr).toBe(1600);
    expect(row.costNote).toContain("in the hour it arrived");
  });
});
