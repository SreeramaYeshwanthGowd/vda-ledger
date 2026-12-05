import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

// Golden fixture (F14): with VDA_FIXTURES=1 and no Coingecko key, the app runs end to end on hand-made data in the
// API's own shapes (src/lib/fixtures.ts), for the synthetic wallet. No network call is made.
//
// The synthetic wallet's swaps, at ₹85 per USD (FY 2026-27):
//   10 Apr  1,000 USDC -> 1,00,00,000 FIXA ($1,000 = ₹85,000)   USDC: no purchase seen
//   10 May  50,00,000 FIXA -> 1,500 USDC (₹1,27,500)             FIXA cost ₹42,500: gain ₹85,000
//   10 Jun  50,00,000 FIXA -> 300 USDC (₹25,500)                 FIXA cost ₹42,500: loss ₹17,000 (ignored)
//   10 Jul  500 USDC -> 2,000 FIXB (₹42,500)                     USDC from 10 May at ₹85: no gain
//   10 Aug  2,000 FIXB -> 900 USDC (₹76,500)                     FIXB cost ₹42,500: gain ₹34,000
// Strict (the first USDC at ₹0 cost): gains 85,000 + 85,000 + 34,000 = ₹2,04,000; tax 61,200 + 2,448 = ₹63,648.
// With the estimate (USDC at its market price, ₹85): gains ₹1,19,000; tax 35,700 + 1,428 = ₹37,128.
// Sale value 85,000 + 1,27,500 + 25,500 + 42,500 + 76,500 = ₹3,57,000; paid ₹2,55,000.

vi.mock("server-only", () => ({}));
vi.mock("@/lib/stats", () => ({ recordReport: vi.fn(async () => {}) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

const network = vi.fn(async () => {
  throw new Error("no network in fixture mode");
});
beforeAll(() => {
  vi.stubEnv("VDA_FIXTURES", "1");
  vi.stubEnv("COINGECKO_API_KEY", "");
  vi.stubEnv("HELIUS_API_KEY", "");
  vi.stubGlobal("fetch", network);
});
afterAll(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const W = "8PRDLHrvtzRvnschf85BoiG9etWqw2Wact5DjBHTXavV";
const get = (path: string) => new NextRequest(`http://localhost${path}`, { headers: { "x-forwarded-for": "192.0.2.77" } });

describe("golden: fixture mode (F14)", () => {
  it("/api/report for the synthetic wallet: 200, 5 swaps in FY 2026-27, strict tax ₹63,648", async () => {
    const { GET } = await import("@/app/api/report/route");
    const { computeReport, swapsInFy } = await import("@/lib/tax");
    const res = await GET(get(`/api/report?wallets=${W}&fy=2026-27&history=1`));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.swaps).toHaveLength(5);
    expect(swapsInFy(data.swaps, "2026-27")).toBe(5);
    expect(computeReport(data.swaps, data.rates, "2026-27").totals).toMatchObject({ incomeInr: 204000, totalTaxInr: 63648 });
    expect(network).not.toHaveBeenCalled();
  });

  it("the full report with estimates (what the website and blink show): ₹37,128", async () => {
    const { buildReport } = await import("@/lib/report-data");
    const { report, estimated } = await buildReport([W], "2026-27");
    expect(estimated).toBe(true);
    expect(report.swapsInYear).toBe(5);
    expect(report.totals).toMatchObject({ considerationInr: 357000, costInr: 255000, incomeInr: 119000, ignoredLossInr: -17000, taxInr: 35700, cessInr: 1428, totalTaxInr: 37128 });
    expect(network).not.toHaveBeenCalled();
  });

  it("the blink answers with the same figure, and the holdings come from the fixture too", async () => {
    const blink = await import("@/app/api/actions/tax/route");
    const res = await blink.POST(
      new NextRequest("http://localhost/api/actions/tax?fy=2026-27", { method: "POST", headers: { "x-forwarded-for": "192.0.2.78" }, body: JSON.stringify({ account: W }) }),
    );
    expect((await res.json()).links.next.action.title).toBe("You owe about ₹37,128 for FY 2026-27");
    const { loadHoldings } = await import("@/lib/report-data");
    const h = await loadHoldings([W]);
    expect(h.balances).toEqual([{ mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", amount: 1200 }]);
    expect(h.usdPrices["EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"]).toBe(1);
    expect(network).not.toHaveBeenCalled();
  });

  // R1-1: a report frozen at T = 1 Jul 2026 00:00 UTC, though the feed has two later swaps (10 Jul, 10 Aug).
  // Swaps 1-3 only, with the estimate (the first 1,000 USDC at ₹85, its price on the day it was sold):
  //   1  10 Apr: USDC cost ₹85,000 (estimated, dated the sale day), sale ₹85,000: income 0
  //   2  10 May: FIXA half of the 10 Apr lot (₹42,500), sale ₹1,27,500: income ₹85,000
  //   3  10 Jun: FIXA the other half (₹42,500), sale ₹25,500: loss, income 0
  // So the ITR file a record made on 1 Jul names has three lines and a total of ₹85,000, whatever came later.
  const FROZEN_CSV = [
    '"Sl. No.","Date of Acquisition","Date of Transfer","Head under which income to be taxed (Business Income/Capital Gain)","Cost of Acquisition","Consideration Received","Income from transfer of VDA (enter nil in case of loss)"',
    "1,10/04/2026,10/04/2026,Capital Gain,85000,85000,0",
    "2,10/04/2026,10/05/2026,Capital Gain,42500,127500,85000",
    "3,10/04/2026,10/06/2026,Capital Gain,42500,25500,0",
    ",,,,,Total,85000",
  ].join("\n");
  const T = "2026-07-01T00:00:00.000Z";

  it("R1-1: frozen as of 1 Jul 2026, the report rebuilds the exact file a record made then names, though swaps came after", async () => {
    const { buildReport } = await import("@/lib/report-data");
    const { toEfilingCsv } = await import("@/lib/tax");
    const { sha256Hex } = await import("@/lib/proof");
    const frozen = await buildReport([W], "2026-27", 1, new Date(T));
    expect(frozen.data.to).toBe(T);
    expect(frozen.report.swapsInYear).toBe(3);
    expect(toEfilingCsv(frozen.report)).toBe(FROZEN_CSV);
    expect(await sha256Hex(toEfilingCsv(frozen.report))).toBe(await sha256Hex(FROZEN_CSV));
    // Not frozen: all five swaps, so a different file.
    const now = await buildReport([W], "2026-27");
    expect(await sha256Hex(toEfilingCsv(now.report))).not.toBe(await sha256Hex(FROZEN_CSV));
    expect(network).not.toHaveBeenCalled();
  });

  it("R1-1: /api/report?asof= reads up to that time only; a time outside the year is refused", async () => {
    const { GET } = await import("@/app/api/report/route");
    const res = await GET(get(`/api/report?wallets=${W}&fy=2026-27&history=1&asof=${encodeURIComponent(T)}`));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.to).toBe(T);
    expect(data.swaps).toHaveLength(3);
    const bad = await GET(get(`/api/report?wallets=${W}&fy=2026-27&asof=2025-12-01T00:00:00.000Z`));
    expect(bad.status).toBe(400);
    expect(await bad.json()).toEqual({ error: "This link's record time isn't inside FY 2026-27." });
  });

  it("any other wallet has no swaps in fixture mode", async () => {
    const { buildReport } = await import("@/lib/report-data");
    expect((await buildReport(["BhBRmCozjt62kQhuKEn8cKKhdN3MrYbR6GJkXN4Seodv"], "2026-27")).report.swapsInYear).toBe(0);
  });
});
