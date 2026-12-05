import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { Transaction } from "@solana/web3.js";
import { computeReport, type RateSeries, type Swap } from "../tax";
import { sha256Hex } from "../proof";

// Golden fixtures (judge round 1, R1-1): the blink's record must be honest and reproducible.
// - A result whose prices failed to load is never recorded and never kept: "Check again" works it out again.
// - The card carries the report's "as of" time and the ITR file's SHA-256 into "open the full report" and "Record on
//   Solana", so the record names the file the card was worked out from, and the website can rebuild that exact file.
// - /verify says what a different file most likely means, instead of a bare "different file".
// Expected values are worked out by hand below; nothing is signed or sent.

vi.mock("server-only", () => ({}));
const buildReport = vi.fn();
vi.mock("@/lib/report-data", async () => ({ isAddress: (await import("@/lib/address")).isAddress, buildReport: (...a: unknown[]) => buildReport(...a) }));
vi.mock("@/lib/stats", () => ({ recordReport: vi.fn(async () => {}) }));
// A real store (this process's memory), so "kept" and "not kept" can be seen.
vi.mock("@/lib/result-store", async () => ({ resultStore: (await import("../blink")).memoryStore() }));
vi.mock("@/lib/solana-rpc", () => ({
  rpc: vi.fn(async () => ({ value: { blockhash: "EETubP5AKHgjPAhzPAFcb8BAY1hMH639CWCFTqi3hq1k", lastValidBlockHeight: 100 } })),
}));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

const blink = await import("@/app/api/actions/tax/route");
const record = await import("@/app/api/actions/tax/record/route");
const open = await import("@/app/api/actions/tax/open/route");
const { checkRecord } = await import("../anchor");
const { istTime } = await import("../format");

const FY = "2026-27";
const T = "2026-07-01T00:00:00.000Z"; // the report's "as of" time
const T_Q = "2026-07-01T00%3A00%3A00.000Z"; // the same, as a query value
const W1 = "H4osqQzpS9NMywUemGAdytntePEtP1ZvSrsSoW1bVRRC";
const W2 = "BhBRmCozjt62kQhuKEn8cKKhdN3MrYbR6GJkXN4Seodv";
const W3 = "8PRDLHrvtzRvnschf85BoiG9etWqw2Wact5DjBHTXavV";

const leg = (mint: string, amount: number, usdPrice: number) => ({ mint, symbol: mint, amount, usdPrice });
// USDC spent with no purchase seen (₹8,000 at ₹0 cost), BONK bought for ₹8,000 and sold for ₹20,000. ₹80 per USD.
const swaps: Swap[] = [
  { id: "a", txHash: "a", time: "2026-05-01T10:00:00Z", wallet: W1, sold: leg("USDC", 100, 1), bought: leg("BONK", 1000, 0.1) },
  { id: "b", txHash: "b", time: "2026-06-01T10:00:00Z", wallet: W1, sold: leg("BONK", 1000, 0.25), bought: leg("USDC", 250, 1) },
];
const report = computeReport(swaps, [[0, 80]] as RateSeries, FY);
// Its ITR file, written out by hand (the same report as record.golden.test.ts).
const CSV = [
  '"Sl. No.","Date of Acquisition","Date of Transfer","Head under which income to be taxed (Business Income/Capital Gain)","Cost of Acquisition","Consideration Received","Income from transfer of VDA (enter nil in case of loss)"',
  "1,,01/05/2026,Capital Gain,0,8000,8000",
  "2,01/05/2026,01/06/2026,Capital Gain,8000,20000,12000",
  ",,,,,Total,20000",
].join("\n");

const req = (path: string, body: unknown, ip: string) =>
  new NextRequest(`http://localhost${path}`, { method: "POST", headers: { "x-forwarded-for": ip }, body: JSON.stringify(body) });

beforeEach(() => buildReport.mockReset());

describe("golden R1-1: a result whose prices failed is never recorded or kept", () => {
  const FAILED_MSG = "Prices for 1 token couldn't be loaded just now, so this result can't be recorded yet. Check again in a minute.";

  it("Record on Solana answers 400 with the reason, and a second press works it out again", async () => {
    buildReport.mockResolvedValue({ report, estimated: true, failedMints: 1, data: { to: T } });
    const first = await record.POST(req(`/api/actions/tax/record?fy=${FY}`, { account: W2 }, "192.0.2.101"));
    expect(first.status).toBe(400);
    expect(await first.json()).toEqual({ message: FAILED_MSG });
    const second = await record.POST(req(`/api/actions/tax/record?fy=${FY}`, { account: W2 }, "192.0.2.101"));
    expect(await second.json()).toEqual({ message: FAILED_MSG });
    expect(buildReport).toHaveBeenCalledTimes(2);
  });

  it("the blink card offers Check again instead of Record on Solana, and pressing again builds again", async () => {
    buildReport.mockResolvedValue({ report, estimated: true, failedMints: 1, data: { to: T } });
    const press = async () => (await (await blink.POST(req(`/api/actions/tax?fy=${FY}`, { account: W3 }, "192.0.2.102"))).json()).links.next.action;
    const card = await press();
    expect(card.links.actions).toEqual([
      { type: "external-link", label: "See every swap and download for ITR", href: `/api/actions/tax/open?fy=${FY}` },
      { type: "post", label: "Check again", href: `/api/actions/tax?fy=${FY}` },
    ]);
    expect(card.description).toContain("Prices for 1 token couldn't be loaded just now, so it counts at ₹0 cost and the figure may be high. Check again in a minute.");
    await press();
    expect(buildReport).toHaveBeenCalledTimes(2);
  });
});

describe("golden R1-1: the record names the file the card was worked out from", () => {
  it("the card's links carry the report's as-of time and its ITR file's SHA-256", async () => {
    buildReport.mockResolvedValue({ report, estimated: false, failedMints: 0, data: { to: T } });
    const res = await blink.POST(req(`/api/actions/tax?fy=${FY}`, { account: W1 }, "192.0.2.103"));
    const card = (await res.json()).links.next.action;
    const sha = await sha256Hex(CSV);
    expect(card.links.actions).toEqual([
      { type: "external-link", label: "See every swap and download for ITR", href: `/api/actions/tax/open?fy=${FY}&asof=${T_Q}&sha=${sha}` },
      { type: "transaction", label: "Record on Solana", href: `/api/actions/tax/record?fy=${FY}&asof=${T_Q}` },
    ]);
    expect(buildReport).toHaveBeenCalledWith([W1], FY);
  });

  it("Record on Solana with the card's as-of time uses that kept result: memo = the hand-written file's SHA-256", async () => {
    // (kept by the previous test's press for W1)
    const res = await record.POST(req(`/api/actions/tax/record?fy=${FY}&asof=${T_Q}`, { account: W1 }, "192.0.2.104"));
    expect(res.status).toBe(200);
    const body = await res.json();
    const tx = Transaction.from(Buffer.from(body.transaction, "base64"));
    expect(Buffer.from(tx.instructions[0].data).toString("utf8")).toBe(`vda-ledger:v1:fy=${FY}:sha256=${await sha256Hex(CSV)}`);
    expect(buildReport).not.toHaveBeenCalled();
    // R1-2: the callback carries the same as-of time, so the completed card can link the exact file.
    expect(body.links.next).toEqual({ type: "post", href: `/api/actions/tax/recorded?fy=${FY}&asof=${T_Q}` });
  });

  it("a record for another as-of time rebuilds the report frozen at that time, never the newer kept one", async () => {
    const T2 = "2026-06-15T00:00:00.000Z";
    buildReport.mockResolvedValue({ report, estimated: false, failedMints: 0, data: { to: T2 } });
    const res = await record.POST(req(`/api/actions/tax/record?fy=${FY}&asof=${encodeURIComponent(T2)}`, { account: W1 }, "192.0.2.104"));
    expect(res.status).toBe(200);
    expect(buildReport).toHaveBeenCalledTimes(1);
    expect(buildReport).toHaveBeenCalledWith([W1], FY, 1, new Date(T2));
  });

  it("a bad as-of time is refused", async () => {
    for (const bad of ["yesterday", "2026-03-31T18:29:59.000Z", "2099-01-01T00:00:00.000Z"]) {
      const res = await record.POST(req(`/api/actions/tax/record?fy=${FY}&asof=${encodeURIComponent(bad)}`, { account: W1 }, "192.0.2.105"));
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ message: "This link's record time isn't inside FY 2026-27." });
    }
    expect(buildReport).not.toHaveBeenCalled();
  });

  it("'open the full report' passes the as-of time and SHA-256 on to the website; anything malformed is left out", async () => {
    const sha = "ab".repeat(32);
    const good = await open.POST(req(`/api/actions/tax/open?fy=${FY}&asof=${T_Q}&sha=${sha}`, { account: W1 }, "192.0.2.106"));
    expect(await good.json()).toEqual({ type: "external-link", externalLink: `http://localhost/?wallet=${W1}&fy=${FY}&asof=${T_Q}&sha=${sha}` });
    const bad = await open.POST(req(`/api/actions/tax/open?fy=${FY}&asof=soon&sha=xyz`, { account: W1 }, "192.0.2.106"));
    expect(await bad.json()).toEqual({ type: "external-link", externalLink: `http://localhost/?wallet=${W1}&fy=${FY}` });
  });

  it("the as-of time in words, in Indian time", () => {
    expect(istTime(T)).toBe("1 Jul 2026, 05:30 IST"); // 00:00 UTC + 5:30
    expect(istTime("2026-12-05T04:35:00.000Z")).toBe("5 Dec 2026, 10:05 IST");
  });
});

describe("golden R1-1: /verify says what a different file means", () => {
  it("a file that isn't the recorded one: the likely reasons and the way to the exact file", () => {
    const tx = { signature: "S", memo: `vda-ledger:v1:fy=${FY}:sha256=${"a".repeat(64)}`, signers: ["W"], blockTime: 1, slot: 1, ok: true };
    expect(checkRecord(tx, "c".repeat(64))).toEqual({
      ok: false,
      wallet: "W",
      fy: FY,
      reason:
        "This isn't the file recorded. The wallet may have traded since, or the report used a typed price or Business income. The full-report link that comes with the record rebuilds the exact file.",
    });
  });
});
