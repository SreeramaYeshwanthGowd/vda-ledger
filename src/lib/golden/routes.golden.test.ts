import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

// Golden fixtures for the website's API routes: what they accept, refuse, and what they record.

vi.mock("server-only", () => ({}));
const loadEstimates = vi.fn(async () => ({ lots: [], series: {}, firstActivity: "2026-04-01T00:00:00.000Z", failedMints: 0 }));
const buildReport = vi.fn();
vi.mock("@/lib/report-data", async () => ({
  isAddress: (await import("@/lib/address")).isAddress,
  MAX_WALLETS: 3,
  loadEstimates: (...a: unknown[]) => loadEstimates(...(a as [])),
  buildReport: (...a: unknown[]) => buildReport(...a),
}));
const recordShare = vi.fn(async () => {});
vi.mock("@/lib/stats", () => ({ recordShare: (...a: unknown[]) => recordShare(...(a as [])) }));
const afterTasks: (() => unknown)[] = [];
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => unknown) => afterTasks.push(fn) }));

const estimate = await import("@/app/api/estimate/route");

const W = "H4osqQzpS9NMywUemGAdytntePEtP1ZvSrsSoW1bVRRC";
const MINT = "So11111111111111111111111111111111111111112";
let ip = 0;
const get = (path: string) => new NextRequest(`http://localhost${path}`, { headers: { "x-forwarded-for": `192.0.2.${++ip}` } });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-05T06:00:00Z"));
  loadEstimates.mockClear();
  buildReport.mockReset();
  recordShare.mockClear();
  afterTasks.length = 0;
});
afterEach(() => vi.useRealTimers());

describe("golden: /api/estimate refuses date ranges no report asks for (F4)", () => {
  const q = (from: string, to: string, first = from) => `/api/estimate?${new URLSearchParams({ wallets: W, mints: MINT, from, to, first })}`;

  it("accepts the widest real range: 3 years of history before an FY, up to now", async () => {
    // FY 2026-27 starts 31 Mar 2026 18:30 UTC; 3 x 365 days before is 1 Apr 2023 18:30 UTC. Up to now: 1,344 days.
    const res = await estimate.GET(get(q("2023-04-01T18:30:00.000Z", "2026-12-05T06:00:00.000Z", "2023-05-01T00:00:00.000Z")));
    expect(res.status).toBe(200);
    expect(loadEstimates).toHaveBeenCalledTimes(1);
  });

  it("accepts a full past year with 3 years before it: 1,461 days", async () => {
    // FY 2025-26 ends 31 Mar 2026 18:29:59.999 UTC; 3 x 365 days before 31 Mar 2025 18:30 UTC is 1 Apr 2022 18:30 UTC.
    const res = await estimate.GET(get(q("2022-04-01T18:30:00.000Z", "2026-03-31T18:29:59.999Z")));
    expect(res.status).toBe(200);
  });

  it.each([
    ["from 1970", "1970-01-01T00:00:00Z", "2026-12-01T00:00:00Z", undefined],
    ["a span over 4 years and a day", "2022-04-01T18:30:00.000Z", "2026-04-02T18:30:00.001Z", undefined],
    ["an end in the future", "2026-04-01T00:00:00Z", "2026-12-05T07:00:00Z", undefined],
    ["a first activity outside the range", "2026-04-01T00:00:00Z", "2026-12-01T00:00:00Z", "2020-01-01T00:00:00Z"],
    ["from after to", "2026-12-01T00:00:00Z", "2026-04-01T00:00:00Z", undefined],
  ])("refuses %s with 400 and no Coingecko calls", async (_name, from, to, first) => {
    const res = await estimate.GET(get(q(from, to, first ?? from)));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Bad date range." });
    expect(loadEstimates).not.toHaveBeenCalled();
  });
});
