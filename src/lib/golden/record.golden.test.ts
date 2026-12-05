import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { Transaction } from "@solana/web3.js";
import { computeReport, type RateSeries, type Swap } from "../tax";
import { sha256Hex } from "../proof";

// Golden fixture (F13): the blink's "Record on Solana" builds a memo transaction for the user's own wallet to sign.
// Nothing is signed or sent here; the transaction is decoded and checked.

vi.mock("server-only", () => ({}));
const buildReport = vi.fn();
vi.mock("@/lib/report-data", async () => ({ isAddress: (await import("@/lib/address")).isAddress, buildReport: (...a: unknown[]) => buildReport(...a) }));
vi.mock("@/lib/stats", () => ({ recordReport: vi.fn(async () => {}) }));
vi.mock("@/lib/result-store", () => ({ resultStore: { get: async () => null, set: async () => {} } }));
vi.mock("@/lib/solana-rpc", () => ({
  rpc: vi.fn(async () => ({ value: { blockhash: "EETubP5AKHgjPAhzPAFcb8BAY1hMH639CWCFTqi3hq1k", lastValidBlockHeight: 100 } })),
}));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

const record = await import("@/app/api/actions/tax/record/route");
const { resultAction } = await import("../blink");

const W = "H4osqQzpS9NMywUemGAdytntePEtP1ZvSrsSoW1bVRRC";
const MEMO = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";
const leg = (mint: string, amount: number, usdPrice: number) => ({ mint, symbol: mint, amount, usdPrice });
// USDC spent with no purchase seen (₹8,000 at ₹0 cost), BONK bought for ₹8,000 and sold for ₹20,000. ₹80 per USD.
const swaps: Swap[] = [
  { id: "a", txHash: "a", time: "2026-05-01T10:00:00Z", wallet: W, sold: leg("USDC", 100, 1), bought: leg("BONK", 1000, 0.1) },
  { id: "b", txHash: "b", time: "2026-06-01T10:00:00Z", wallet: W, sold: leg("BONK", 1000, 0.25), bought: leg("USDC", 250, 1) },
];
const report = computeReport(swaps, [[0, 80]] as RateSeries, "2026-27");
// The ITR file for that report, written out by hand.
const CSV = [
  '"Sl. No.","Date of Acquisition","Date of Transfer","Head under which income to be taxed (Business Income/Capital Gain)","Cost of Acquisition","Consideration Received","Income from transfer of VDA (enter nil in case of loss)"',
  "1,,01/05/2026,Capital Gain,0,8000,8000",
  "2,01/05/2026,01/06/2026,Capital Gain,8000,20000,12000",
  ",,,,,Total,20000",
].join("\n");

const post = (fy: string, body: unknown) =>
  record.POST(new NextRequest(`http://localhost/api/actions/tax/record?fy=${fy}`, { method: "POST", headers: { "x-forwarded-for": "192.0.2.90" }, body: JSON.stringify(body) }));

beforeEach(() => buildReport.mockReset());

describe("golden: Record on Solana from the blink (F13)", () => {
  it("the result card offers it, as a transaction action", async () => {
    const card = await resultAction("https://x.example", "2026-27", { report, estimated: false, failedMints: 0 });
    expect(card.links?.actions).toContainEqual({ type: "transaction", label: "Record on Solana", href: "/api/actions/tax/record?fy=2026-27" });
  });

  it("POST { account } gives an unsigned transaction: fee payer = account, one Memo instruction with the file's SHA-256", async () => {
    buildReport.mockResolvedValue({ report, estimated: false, failedMints: 0 });
    const res = await post("2026-27", { account: W });
    expect(res.status).toBe(200);
    expect(res.headers.get("x-action-version")).toBe("2.4");
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    const body = await res.json();
    expect(body.type).toBe("transaction");
    const tx = Transaction.from(Buffer.from(body.transaction, "base64"));
    expect(tx.feePayer?.toBase58()).toBe(W);
    expect(tx.signatures.every((s) => s.signature === null)).toBe(true); // nobody has signed it
    expect(tx.instructions).toHaveLength(1);
    expect(tx.instructions[0].programId.toBase58()).toBe(MEMO);
    expect(Buffer.from(tx.instructions[0].data).toString("utf8")).toBe(`vda-ledger:v1:fy=2026-27:sha256=${await sha256Hex(CSV)}`);
    // R1-2: after sending, the client POSTs { account, signature } to the callback, which reads the transaction back
    // before it says "Recorded" (recorded.golden.test.ts). No inline "Recorded" card before Solana has it.
    expect(body.links.next).toEqual({ type: "post", href: "/api/actions/tax/recorded?fy=2026-27" });
  });

  it("refuses with a message (and the Actions headers) when it can't build one", async () => {
    for (const [fy, body, message] of [
      ["2030-31", { account: W }, "Financial year 2030-31 hasn't started yet."],
      ["2026-27", {}, "Connect a Solana wallet first."],
    ] as const) {
      const res = await post(fy, body);
      expect(res.status).toBe(400);
      expect(res.headers.get("x-blockchain-ids")).toBe("solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp");
      expect(await res.json()).toEqual({ message });
    }
    buildReport.mockResolvedValue({ report: computeReport([], [[0, 80]], "2026-27"), estimated: false, failedMints: 0 });
    expect(await (await post("2026-27", { account: W })).json()).toEqual({ message: "There are no swaps in FY 2026-27 to record." });
    expect(record.OPTIONS().headers.get("x-action-version")).toBe("2.4");
  });
});
