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

  it("any other wallet has no swaps in fixture mode", async () => {
    const { buildReport } = await import("@/lib/report-data");
    expect((await buildReport(["BhBRmCozjt62kQhuKEn8cKKhdN3MrYbR6GJkXN4Seodv"], "2026-27")).report.swapsInYear).toBe(0);
  });
});
