import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { AnchorTx } from "../anchor";

// Golden fixtures (judge round 1, R1-2 and R1-3): "Record on Solana" only says "Recorded" once Solana has the
// transaction. Per the Solana Actions spec, a transaction answer's `links.next` of type "post" makes the client POST
// { account, signature } to its href once the transaction is sent, and show the NextAction it answers with. Our
// callback reads the transaction back (retrying for about 10 s), lists it on /stats, and answers with a completed card
// that names the /verify link; if Solana doesn't have it yet, a "Sent, waiting for Solana to confirm" card with Check
// again (a "post" button, so its POST carries only { account }: the signature rides in the href).
// Expected values are worked out by hand from the spec; nothing is signed or sent.

vi.mock("server-only", () => ({}));
const anchorTx = vi.fn<(sig: string) => Promise<AnchorTx | null>>();
vi.mock("@/lib/solana-rpc", async () => ({ anchorTx: (s: string) => anchorTx(s), isSignature: (s: string) => s.length >= 86 && s.length <= 88 }));
const recordProof = vi.fn(async () => true);
vi.mock("@/lib/stats", () => ({ recordProof: (...a: unknown[]) => recordProof(...(a as [])) }));

const recorded = await import("@/app/api/actions/tax/recorded/route");
const { nextFor, stepFor } = await import("../blink-client");
const { readTxConfirmed } = await import("../tx-wait");

const FY = "2026-27";
const W = "H4osqQzpS9NMywUemGAdytntePEtP1ZvSrsSoW1bVRRC";
const OTHER = "8PRDLHrvtzRvnschf85BoiG9etWqw2Wact5DjBHTXavV";
const SIG = "3ZeEhpwocXKXRAnW1QWCXh4rLcXhrsJG7psa7UsKuHaKidmLjJeGE9UM7W7k9XQxvS6UaZEsbLqVuppv5dtbL53F";
const SHA = "ab".repeat(32);
const T_Q = "2026-07-01T00%3A00%3A00.000Z"; // 2026-07-01T00:00:00.000Z (05:30 IST) as a query value
const ORIGIN = "https://vda-ledger.vercel.app";
const good: AnchorTx = { signature: SIG, memo: `vda-ledger:v1:fy=${FY}:sha256=${SHA}`, signers: [W], blockTime: 1796299995, slot: 1, ok: true };

const post = (query: string, body: unknown) =>
  recorded.POST(new NextRequest(`${ORIGIN}/api/actions/tax/recorded?${query}`, { method: "POST", headers: { "x-forwarded-for": "192.0.2.120" }, body: JSON.stringify(body) }));

beforeEach(() => {
  anchorTx.mockReset();
  recordProof.mockClear();
});
afterEach(() => vi.useRealTimers());

describe("golden R1-2: the record callback", () => {
  it("a confirmed memo transaction: completed card with the /verify link and the exact-file link, listed on /stats once", async () => {
    anchorTx.mockResolvedValue(good);
    const res = await post(`fy=${FY}&asof=${T_Q}`, { account: W, signature: SIG });
    expect(res.status).toBe(200);
    expect(res.headers.get("x-action-version")).toBe("2.4");
    const body = await res.json();
    expect(body).toEqual({
      type: "completed",
      icon: `${ORIGIN}/api/actions/tax/card`,
      title: "Recorded on Solana",
      label: "Recorded",
      description:
        `Your wallet signed the fingerprint (SHA-256) of your FY 2026-27 ITR file, as worked out at 1 Jul 2026, 05:30 IST. ` +
        `Anyone can check it at vda-ledger.vercel.app/verify?tx=${SIG}. ` +
        `To download that exact file: vda-ledger.vercel.app/?wallet=${W}&fy=2026-27&asof=${T_Q}&sha=${SHA}`,
    });
    expect(body.description).toMatch(new RegExp(`/verify\\?tx=${SIG}`));
    expect(recordProof).toHaveBeenCalledTimes(1);
    expect(recordProof).toHaveBeenCalledWith({ signature: SIG, wallet: W, fy: FY, blockTime: 1796299995 });
  });

  it("without an as-of time, the card names the /verify link only", async () => {
    anchorTx.mockResolvedValue(good);
    const body = await (await post(`fy=${FY}`, { account: W, signature: SIG })).json();
    expect(body.description).toBe(`Your wallet signed the fingerprint (SHA-256) of your FY 2026-27 ITR file. Anyone can check it at vda-ledger.vercel.app/verify?tx=${SIG}.`);
  });

  it("not found after the retries (about 10 s): 'Sent, waiting for Solana to confirm' with Check again; nothing listed", async () => {
    vi.useFakeTimers();
    anchorTx.mockResolvedValue(null);
    const pending = post(`fy=${FY}&asof=${T_Q}`, { account: W, signature: SIG });
    await vi.advanceTimersByTimeAsync(10_000);
    const res = await pending;
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      type: "action",
      icon: `${ORIGIN}/api/actions/tax/card`,
      title: "Sent, waiting for Solana to confirm",
      description: "Your wallet sent the record, but Solana hasn't confirmed it yet. That can take a minute when the network is busy: press Check again in a moment.",
      label: "Check again",
      links: { actions: [{ type: "post", label: "Check again", href: `/api/actions/tax/recorded?fy=${FY}&asof=${T_Q}&sig=${SIG}` }] },
    });
    expect(anchorTx).toHaveBeenCalledTimes(5);
    expect(recordProof).not.toHaveBeenCalled();
  });

  it("Check again (a post button: { account }, the signature in the href) answers as a post: the next card inline", async () => {
    anchorTx.mockResolvedValue(good);
    const body = await (await post(`fy=${FY}&asof=${T_Q}&sig=${SIG}`, { account: W })).json();
    expect(body).toMatchObject({ type: "post", links: { next: { type: "inline", action: { type: "completed", title: "Recorded on Solana" } } } });
    expect(recordProof).toHaveBeenCalledTimes(1);
  });

  it("a failed transaction, or one that isn't this wallet's record for the year, is refused with the reason", async () => {
    anchorTx.mockResolvedValue({ ...good, ok: false });
    expect(await (await post(`fy=${FY}`, { account: W, signature: SIG })).json()).toEqual({
      message: "Solana says this transaction failed, so nothing was recorded. Press Record on Solana again.",
    });
    for (const tx of [{ ...good, signers: [OTHER] }, { ...good, memo: "gm" }, { ...good, memo: `vda-ledger:v1:fy=2025-26:sha256=${SHA}` }]) {
      anchorTx.mockResolvedValue(tx);
      const res = await post(`fy=${FY}`, { account: W, signature: SIG });
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ message: "This transaction isn't a VDA Ledger record for FY 2026-27 signed by this wallet." });
    }
    expect(recordProof).not.toHaveBeenCalled();
  });

  it("bad input is refused before anything is read", async () => {
    expect(await (await post(`fy=${FY}`, { account: "x", signature: SIG })).json()).toEqual({ message: "Connect a Solana wallet first." });
    expect(await (await post(`fy=${FY}`, { account: W, signature: "abc" })).json()).toEqual({ message: "That isn't a Solana transaction signature." });
    expect(await (await post(`fy=2030-31`, { account: W, signature: SIG })).json()).toEqual({ message: "Financial year 2030-31 hasn't started yet." });
    expect(anchorTx).not.toHaveBeenCalled();
  });
});

describe("golden R1-2: the /blink page follows links.next of type post", () => {
  it("a transaction answer with a post callback: sign, then POST { account, signature } to it", () => {
    const tx = Buffer.from([1, 2, 3]).toString("base64");
    expect(stepFor(true, 200, { type: "transaction", transaction: tx, links: { next: { type: "post", href: "/api/actions/tax/recorded?fy=2026-27" } } })).toEqual({
      kind: "sign",
      transaction: new Uint8Array([1, 2, 3]),
      message: null,
      next: null,
      callback: "/api/actions/tax/recorded?fy=2026-27",
    });
  });

  it("the callback's answer is a NextAction: shown as it is; an error shows its message", () => {
    const done = { type: "completed", icon: "i", title: "Recorded on Solana", description: "d", label: "Recorded" };
    expect(nextFor(true, 200, done)).toEqual({ kind: "show", action: done });
    const wait = { type: "action", icon: "i", title: "Sent, waiting for Solana to confirm", description: "d", label: "Check again", links: { actions: [] } };
    expect(nextFor(true, 200, wait)).toEqual({ kind: "show", action: wait });
    expect(nextFor(false, 400, { message: "m" })).toEqual({ kind: "error", message: "m" });
    expect(nextFor(true, 200, { type: "post" })).toEqual({ kind: "error", message: "The action sent an answer this page can't show." });
  });
});

describe("golden R1-3: /verify?tx= waits for a just-sent transaction", () => {
  it("404, 404, 200: 'confirming' twice, then the transaction; never an error inside 20 s", async () => {
    const answers = [404, 404, 200];
    const read = vi.fn(async () => ({ status: answers.shift()!, body: {} }));
    const onPending = vi.fn();
    const sleep = vi.fn(async () => {});
    expect(await readTxConfirmed(read, { onPending, sleep })).toEqual({ status: 200, body: {} });
    expect(read).toHaveBeenCalledTimes(3);
    expect(onPending).toHaveBeenCalledTimes(2);
    expect(sleep.mock.calls).toEqual([[4000], [4000]]);
  });

  it("still 404 after 20 s: six reads (0, 4, 8, 12, 16, 20 s), then the 404 is the answer", async () => {
    const read = vi.fn(async () => ({ status: 404, body: { error: "Transaction not found yet." } }));
    const r = await readTxConfirmed(read, { sleep: async () => {} });
    expect(r.status).toBe(404);
    expect(read).toHaveBeenCalledTimes(6);
  });

  it("anything but a 404 is the answer at once (a 400 or 502 isn't 'not confirmed yet')", async () => {
    const read = vi.fn(async () => ({ status: 502, body: {} }));
    expect((await readTxConfirmed(read, { sleep: async () => {} })).status).toBe(502);
    expect(read).toHaveBeenCalledTimes(1);
  });
});
