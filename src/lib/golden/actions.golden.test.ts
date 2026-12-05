import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { computeReport, type RateSeries, type Swap } from "../tax";

// Golden fixtures for the Solana Actions routes (actions spec v2.4): every response, errors and OPTIONS
// included, carries CORS and the X-Action-Version / X-Blockchain-Ids headers; and a signed card can't be edited.

vi.mock("server-only", () => ({}));
const buildReport = vi.fn();
vi.mock("@/lib/report-data", async () => ({ isAddress: (await import("@/lib/address")).isAddress, buildReport: (...a: unknown[]) => buildReport(...a) }));
vi.mock("@/lib/stats", () => ({ recordReport: vi.fn(async () => {}) }));
// No result kept between cases: each press works the report out (the store itself is pinned in blink/result-store goldens).
vi.mock("@/lib/result-store", () => ({ resultStore: { get: async () => null, set: async () => {} } }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

const { GET, POST, OPTIONS } = await import("@/app/api/actions/tax/route");
const actionsJson = await import("@/app/actions.json/route");
const open = await import("@/app/api/actions/tax/open/route");
const { cardIsSigned, signedQuery } = await import("../actions");
const { CoingeckoError } = await import("../coingecko");

const W = "H4osqQzpS9NMywUemGAdytntePEtP1ZvSrsSoW1bVRRC";
const HEADERS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET,POST,PUT,OPTIONS",
  "access-control-expose-headers": "X-Action-Version, X-Blockchain-Ids",
  "x-action-version": "2.4",
  "x-blockchain-ids": "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp",
};
function expectActionHeaders(res: Response) {
  for (const [k, v] of Object.entries(HEADERS)) expect(res.headers.get(k), k).toBe(v);
  expect(res.headers.get("access-control-allow-headers")).toContain("Content-Type");
}

let ip = 0;
const req = (path: string, init: { method?: string; body?: unknown } = {}) =>
  new NextRequest(`http://localhost${path}`, {
    method: init.method ?? "GET",
    headers: { "x-forwarded-for": `198.51.100.${++ip}`, "content-type": "application/json" },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });

const rates: RateSeries = [[0, 80]];
const leg = (mint: string, amount: number, usdPrice: number) => ({ mint, symbol: mint, amount, usdPrice });
const swaps: Swap[] = [
  { id: "a", txHash: "a", time: "2026-05-01T10:00:00Z", wallet: W, sold: leg("USDC", 100, 1), bought: leg("BONK", 1000, 0.1) },
  { id: "b", txHash: "b", time: "2026-06-01T10:00:00Z", wallet: W, sold: leg("BONK", 1000, 0.25), bought: leg("USDC", 250, 1) },
];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-05T06:00:00Z"));
  vi.stubEnv("CARD_SECRET", "golden-test-secret");
  buildReport.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("golden: /api/actions/tax", () => {
  it("GET: the question card, with this year and last year as buttons", async () => {
    const res = await GET(req("/api/actions/tax"));
    expectActionHeaders(res);
    expect(await res.json()).toMatchObject({
      type: "action",
      icon: "http://localhost/api/actions/tax/card",
      title: "How much crypto tax do you owe in India?",
      label: "Check my tax",
      links: {
        actions: [
          { type: "post", label: "FY 2026-27 so far", href: "/api/actions/tax?fy=2026-27" },
          { type: "post", label: "FY 2025-26", href: "/api/actions/tax?fy=2025-26" },
        ],
      },
    });
  });

  it("OPTIONS: preflight with the same headers", async () => {
    const res = OPTIONS();
    expect(res.status).toBe(200);
    expectActionHeaders(res);
  });

  it("POST: the answer as the next inline card", async () => {
    buildReport.mockResolvedValue({ report: computeReport(swaps, rates, "2026-27"), estimated: false, failedMints: 0 });
    const res = await POST(req("/api/actions/tax?fy=2026-27", { method: "POST", body: { account: W } }));
    expect(res.status).toBe(200);
    expectActionHeaders(res);
    const body = await res.json();
    expect(body).toMatchObject({ type: "post", links: { next: { type: "inline", action: { type: "action", title: "You owe about ₹6,240 for FY 2026-27" } } } });
    expect(buildReport).toHaveBeenCalledWith([W], "2026-27");
  });

  it("POST errors are { message } with a 4xx/5xx status and the same headers", async () => {
    const cases: [NextRequest, number, string][] = [
      [req("/api/actions/tax?fy=2030-31", { method: "POST", body: { account: W } }), 400, "Financial year 2030-31 hasn't started yet."],
      [req("/api/actions/tax?fy=2026-27", { method: "POST", body: {} }), 400, "Connect a Solana wallet first."],
      [req("/api/actions/tax?fy=2026-27", { method: "POST", body: { account: "not-an-address" } }), 400, "Connect a Solana wallet first."],
    ];
    for (const [r, status, message] of cases) {
      const res = await POST(r);
      expect(res.status).toBe(status);
      expectActionHeaders(res);
      expect(await res.json()).toEqual({ message });
    }
    buildReport.mockRejectedValue(new CoingeckoError("Coingecko 429", 429));
    let res = await POST(req("/api/actions/tax?fy=2026-27", { method: "POST", body: { account: W } }));
    expect(res.status).toBe(500);
    expectActionHeaders(res);
    expect(await res.json()).toEqual({ message: "The price service is busy. Try again in a minute." });
    buildReport.mockRejectedValue(new Error("boom"));
    res = await POST(req("/api/actions/tax?fy=2026-27", { method: "POST", body: { account: W } }));
    expect(res.status).toBe(500);
    expectActionHeaders(res);
    expect(await res.json()).toEqual({ message: "Couldn't read this wallet's swaps. Try again, or use the website." });
  });

  it("POST over the hourly limit: 429 with the same headers", async () => {
    buildReport.mockResolvedValue({ report: computeReport([], rates, "2026-27"), estimated: false, failedMints: 0 });
    // R1-14: counted per wallet as well as per network, so a wallet no earlier test pressed.
    const FRESH = "So11111111111111111111111111111111111111112";
    const same = () => new NextRequest("http://localhost/api/actions/tax?fy=2026-27", { method: "POST", headers: { "x-forwarded-for": "198.51.100.250" }, body: JSON.stringify({ account: FRESH }) });
    for (let i = 0; i < 30; i++) expect((await POST(same())).status).toBe(200);
    const res = await POST(same());
    expect(res.status).toBe(429);
    expectActionHeaders(res);
    expect(await res.json()).toEqual({ message: "Too many checks for this wallet or network. Try again in an hour." });
  });
});

describe("golden: /actions.json and /api/actions/tax/open", () => {
  it("actions.json maps /tax to the action, with the headers", async () => {
    const res = actionsJson.GET();
    expectActionHeaders(res);
    // F11: the API paths themselves are also mapped, so a client given an /api/actions/... link resolves it.
    expect((await res.json()).rules).toEqual([
      { pathPattern: "/tax", apiPath: "/api/actions/tax" },
      { pathPattern: "/api/actions/**", apiPath: "/api/actions/**" },
    ]);
    expectActionHeaders(actionsJson.OPTIONS());
  });

  it("open: an external link to the full report for the connected wallet, and errors with headers", async () => {
    let res = await open.POST(req("/api/actions/tax/open?fy=2026-27", { method: "POST", body: { account: W } }));
    expectActionHeaders(res);
    expect(await res.json()).toEqual({ type: "external-link", externalLink: `http://localhost/?wallet=${W}&fy=2026-27` });
    res = await open.POST(req("/api/actions/tax/open?fy=2026-27", { method: "POST", body: {} }));
    expect(res.status).toBe(400);
    expectActionHeaders(res);
    expectActionHeaders(open.OPTIONS());
  });
});

describe("golden: signed card numbers", () => {
  it("a card's figures can't be edited: changing tax, gains, swaps, year or wallet, or dropping the signature, fails", async () => {
    const q = new URLSearchParams(await signedQuery({ fy: "2026-27", taxInr: 572308, gainsInr: 1834319, swaps: 1332, wallet: W }));
    expect(q.get("tax")).toBe("572308");
    expect(await cardIsSigned(q)).toBe(true);
    for (const [k, v] of [["tax", "0"], ["gains", "1"], ["swaps", "1"], ["fy", "2025-26"], ["w", "BhBRmCozjt62kQhuKEn8cKKhdN3MrYbR6GJkXN4Seodv"]]) {
      const t = new URLSearchParams(q);
      t.set(k, v);
      expect(await cardIsSigned(t), k).toBe(false);
    }
    const noW = new URLSearchParams(q);
    noW.delete("w");
    expect(await cardIsSigned(noW)).toBe(false);
    const noSig = new URLSearchParams(q);
    noSig.delete("sig");
    expect(await cardIsSigned(noSig)).toBe(false);
    // Order doesn't matter; only the values do.
    const shuffled = new URLSearchParams([...q.entries()].reverse());
    expect(await cardIsSigned(shuffled)).toBe(true);
  });
});
