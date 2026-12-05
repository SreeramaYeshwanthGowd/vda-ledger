import { describe, expect, it } from "vitest";
import { Buffer } from "buffer";
import { PublicKey, SystemProgram, Transaction, TransactionInstruction } from "@solana/web3.js";
import { checkSignable, pressBlocked, stepFor, type LinkedAction } from "../blink-client";

// Golden fixtures (F13): the /blink page's own small blink client. It renders our Action the way a wallet would, and
// for "Record on Solana" hands the unsigned transaction to the connected wallet. Expected values come from the Solana
// Actions spec (POST answers: external-link, transaction with links.next inline, errors as { message }) and from what a
// careful client must refuse. The transactions below are built by hand with web3.js, not with the app's memo builder.
// Nothing is signed or sent.

const W = "H4osqQzpS9NMywUemGAdytntePEtP1ZvSrsSoW1bVRRC";
const OTHER = "8PRDLHrvtzRvnschf85BoiG9etWqw2Wact5DjBHTXavV";
const MEMO = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
const BLOCKHASH = "EETubP5AKHgjPAhzPAFcb8BAY1hMH639CWCFTqi3hq1k";
const RECORD = `vda-ledger:v1:fy=2026-27:sha256=${"ab".repeat(32)}`;

const record: LinkedAction = { type: "transaction", label: "Record on Solana", href: "/api/actions/tax/record?fy=2026-27" };
const check: LinkedAction = { type: "post", label: "2026-27", href: "/api/actions/tax?fy=2026-27" };

function tx(payer: string, ...ixs: TransactionInstruction[]): Uint8Array {
  const t = new Transaction({ feePayer: new PublicKey(payer), blockhash: BLOCKHASH, lastValidBlockHeight: 100 });
  t.add(...ixs);
  return new Uint8Array(t.serialize({ requireAllSignatures: false, verifySignatures: false }));
}
const memoIx = (signer: string, text: string) =>
  new TransactionInstruction({ programId: MEMO, keys: [{ pubkey: new PublicKey(signer), isSigner: true, isWritable: false }], data: Buffer.from(text, "utf8") });

describe("golden: /blink, before a press", () => {
  it("needs an address for any button", () => {
    expect(pressBlocked(check, "  ", null)).toBe("Connect a wallet or use the sample wallet first.");
    expect(pressBlocked(check, W, null)).toBeNull(); // the sample wallet or a pasted address can check
  });

  it("Record on Solana needs the connected wallet itself, one that can sign transactions", () => {
    const own = "Record on Solana needs your own wallet to sign: connect it above. A sample or pasted address can't sign.";
    expect(pressBlocked(record, W, null)).toBe(own);
    expect(pressBlocked(record, W, { address: OTHER, canSend: true })).toBe(own); // connected one wallet, then pasted another
    expect(pressBlocked(record, W, { address: W, canSend: false })).toBe("This wallet can't sign transactions on this page. Open the blink in your wallet app instead.");
    expect(pressBlocked(record, ` ${W} `, { address: W, canSend: true })).toBeNull();
  });
});

describe("golden: /blink, the action's answer", () => {
  it("an error is shown with the action's message", () => {
    expect(stepFor(false, 400, { message: "Connect a Solana wallet first." })).toEqual({ kind: "error", message: "Connect a Solana wallet first." });
    expect(stepFor(false, 502, {})).toEqual({ kind: "error", message: "Request failed (502)" });
  });

  it("an external link opens on this site (path and query only)", () => {
    expect(stepFor(true, 200, { type: "external-link", externalLink: "https://vda-ledger.vercel.app/tax?wallet=W1&fy=2026-27" })).toEqual({
      kind: "navigate",
      path: "/tax?wallet=W1&fy=2026-27",
    });
  });

  it("a post answer with links.next inline shows the next card", () => {
    const next = { type: "action", icon: "i", title: "You owe about ₹10", description: "d", label: "Open" };
    expect(stepFor(true, 200, { type: "post", links: { next: { type: "inline", action: next } } })).toEqual({ kind: "show", action: next });
  });

  it("a transaction answer goes to the wallet as bytes, with the completed card to show after", () => {
    const bytes = tx(W, memoIx(W, RECORD));
    const done = { type: "completed", icon: "i", title: "Recorded on Solana", description: "d", label: "Recorded" };
    const step = stepFor(true, 200, { type: "transaction", transaction: Buffer.from(bytes).toString("base64"), message: "m", links: { next: { type: "inline", action: done } } });
    expect(step).toEqual({ kind: "sign", transaction: bytes, message: "m", next: done });
    expect(stepFor(true, 200, { type: "transaction", transaction: Buffer.from(bytes).toString("base64") })).toEqual({ kind: "sign", transaction: bytes, message: null, next: null });
    expect(stepFor(true, 200, { type: "transaction" })).toEqual({ kind: "error", message: "The action didn't send a transaction to sign." });
  });

  it("anything else is an error, not a silent nothing", () => {
    expect(stepFor(true, 200, { type: "action", title: "x" })).toEqual({ kind: "error", message: "The action sent an answer this page can't show." });
  });
});

describe("golden: /blink, the transaction is checked before the wallet sees it", () => {
  it("one VDA Ledger memo, paid and signed by the connected wallet: passes, and names the memo", () => {
    expect(checkSignable(tx(W, memoIx(W, RECORD)), W)).toEqual({ ok: true, memo: RECORD });
  });

  it("anything else is refused, with the reason", () => {
    expect(checkSignable(tx(OTHER, memoIx(OTHER, RECORD)), W)).toEqual({ ok: false, reason: "This transaction would be paid by a different wallet, so it wasn't sent to your wallet." });
    const transfer = SystemProgram.transfer({ fromPubkey: new PublicKey(W), toPubkey: new PublicKey(OTHER), lamports: 1_000_000 });
    expect(checkSignable(tx(W, memoIx(W, RECORD), transfer), W)).toEqual({ ok: false, reason: "This transaction does more than write a memo, so it wasn't sent to your wallet." });
    expect(checkSignable(tx(W, memoIx(W, RECORD), memoIx(W, RECORD)), W)).toEqual({ ok: false, reason: "This transaction does more than write a memo, so it wasn't sent to your wallet." });
    expect(checkSignable(tx(W, memoIx(W, "gm")), W)).toEqual({ ok: false, reason: "The memo isn't a VDA Ledger record, so it wasn't sent to your wallet." });
    expect(checkSignable(new Uint8Array([1, 2, 3]), W)).toEqual({ ok: false, reason: "This page can only pass on a plain memo transaction, so it wasn't sent to your wallet." });
  });
});
