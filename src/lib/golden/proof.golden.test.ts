import { describe, expect, it } from "vitest";
import bs58 from "bs58";
import nacl from "tweetnacl";
import { anchorMemo, checkAnchor, checkRecord, parseAnchorMemo, type AnchorTx } from "../anchor";
import { checkProof, hashesInMessage, proofMessage, sha256Hex, walletsInMessage, yearInMessage } from "../proof";
import { buildTree } from "../tree";
import { computeReport, type RateSeries, type Swap } from "../tax";

// Golden fixtures for the ownership proof (signed message), the on-chain memo, and the breakdown tree.

const key = (seed: number) => {
  const k = nacl.sign.keyPair.fromSeed(new Uint8Array(32).fill(seed));
  return { address: bs58.encode(k.publicKey), sign: (m: string) => bs58.encode(nacl.sign.detached(new TextEncoder().encode(m), k.secretKey)) };
};
const ABC = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"; // SHA-256("abc"), FIPS 180-2 test vector

describe("golden: proof message", () => {
  it("hashes like the standard SHA-256", async () => {
    expect(await sha256Hex("abc")).toBe(ABC);
  });

  it("names the wallet, the year and each file, and the time signed", () => {
    expect(proofMessage("W1", "2026-27", [ABC, "b".repeat(64)], new Date("2026-12-05T06:00:00Z"))).toBe(
      [
        "VDA Ledger ownership proof",
        "I control the Solana wallet W1.",
        "Report: Schedule VDA, financial year 2026-27.",
        `File SHA-256: ${ABC}`,
        `File SHA-256: ${"b".repeat(64)}`,
        "Signed: 2026-12-05T06:00:00.000Z",
      ].join("\n"),
    );
    const three = proofMessage(["A1", "B2", "C3"], "2026-27", [ABC], new Date("2026-12-05T06:00:00Z"));
    expect(three.split("\n")[1]).toBe("I control the Solana wallets A1, B2 and C3.");
    expect(walletsInMessage(three)).toEqual(["A1", "B2", "C3"]);
    expect(hashesInMessage(three)).toEqual([ABC]);
  });

  it("is valid only when every wallet named has signed this exact message", () => {
    const a = key(1);
    const b = key(2);
    const msg = proofMessage([a.address, b.address], "2026-27", [ABC], new Date("2026-12-05T06:00:00Z"));
    const both = { message: msg, address: a.address, signature: a.sign(msg), signers: [{ address: a.address, signature: a.sign(msg) }, { address: b.address, signature: b.sign(msg) }] };
    expect(checkProof(both)).toEqual({ ok: true, signed: [a.address, b.address], unsigned: [] });
    expect(checkProof({ ...both, signers: both.signers.slice(0, 1) })).toEqual({ ok: false, signed: [a.address], unsigned: [b.address] });
    const edited = msg.replace("2026-27", "2025-26");
    expect(checkProof({ ...both, message: edited }).ok).toBe(false);
    // A signer the message doesn't name adds nothing.
    const c = key(3);
    const solo = proofMessage(a.address, "2026-27", [ABC], new Date(0));
    expect(checkProof({ message: solo, address: c.address, signature: c.sign(solo) })).toEqual({ ok: false, signed: [], unsigned: [a.address] });
  });
});

describe("golden: memo on Solana", () => {
  const memo = `vda-ledger:v1:fy=2026-27:sha256=${ABC}`;
  const tx: AnchorTx = { signature: "sig", memo, signers: ["W"], blockTime: 1, slot: 1, ok: true };

  it("is exactly vda-ledger:v1:fy=<year>:sha256=<64 lowercase hex>", () => {
    expect(anchorMemo("2026-27", ABC)).toBe(memo);
    expect(memo).toHaveLength(96);
    expect(parseAnchorMemo(memo)).toEqual({ fy: "2026-27", sha256: ABC });
    expect(parseAnchorMemo(`[96] ${memo}`)).toEqual({ fy: "2026-27", sha256: ABC });
    expect(parseAnchorMemo(memo.toUpperCase())).toBeNull();
    expect(parseAnchorMemo(memo.slice(0, -1))).toBeNull();
  });

  it("checks success, memo, signer and file, in that order, with a reason for each", () => {
    expect(checkAnchor(tx, "W", [ABC])).toEqual({ ok: true, reason: "Recorded on Solana by this wallet." });
    expect(checkAnchor({ ...tx, ok: false }, "W", [ABC])).toEqual({ ok: false, reason: "The transaction failed on chain." });
    expect(checkAnchor({ ...tx, memo: null }, "W", [ABC])).toEqual({ ok: false, reason: "The transaction has no VDA Ledger memo." });
    expect(checkAnchor(tx, ["X", "Y"], [ABC])).toEqual({ ok: false, reason: "The transaction wasn't signed by a wallet in this report." });
    expect(checkAnchor(tx, "W", ["c".repeat(64)])).toEqual({ ok: false, reason: "The memo names a different file." });
  });

  it("checks the memo's year against the proof's year (F11)", () => {
    const message = proofMessage("W", "2026-27", [ABC], new Date("2026-12-05T06:00:00Z"));
    expect(yearInMessage(message)).toBe("2026-27");
    const older = { ...tx, memo: `vda-ledger:v1:fy=2025-26:sha256=${ABC}` };
    expect(checkAnchor(older, "W", [ABC], yearInMessage(message))).toEqual({ ok: false, reason: "The memo names a different year." });
    expect(checkAnchor(tx, "W", [ABC], "2026-27")).toEqual({ ok: true, reason: "Recorded on Solana by this wallet." });
  });
});

describe("golden: checking a record made from the blink, by its transaction (F13)", () => {
  const tx: AnchorTx = { signature: "sig", memo: `vda-ledger:v1:fy=2026-27:sha256=${ABC}`, signers: ["W"], blockTime: 1796299995, slot: 1, ok: true };

  it("names the wallet that signed, and says whether the file matches", () => {
    expect(checkRecord(tx, ABC)).toEqual({ ok: true, wallet: "W", fy: "2026-27", reason: "The file matches the record signed by wallet W." });
    expect(checkRecord(tx, "c".repeat(64))).toEqual({ ok: false, wallet: "W", fy: "2026-27", reason: "The memo names a different file." });
    expect(checkRecord(tx, null)).toEqual({ ok: true, wallet: "W", fy: "2026-27", reason: "Recorded by wallet W. Add the ITR file to check it's the same one." });
    expect(checkRecord({ ...tx, ok: false }, ABC)).toMatchObject({ ok: false, reason: "The transaction failed on chain." });
    expect(checkRecord({ ...tx, memo: "gm" }, ABC)).toMatchObject({ ok: false, reason: "The transaction has no VDA Ledger memo." });
  });
});

describe("golden: breakdown tree", () => {
  it("rolls lots into the sale and sales into the token, matching the report's lines", () => {
    // 20 JUP sold for ₹3,200 from lots of ₹800 and ₹2,400 (see tax.golden.json one-sale-two-lots-nil-per-line).
    const leg = (mint: string, amount: number, usdPrice: number) => ({ mint, symbol: mint, amount, usdPrice });
    const swaps: Swap[] = [
      { id: "1", txHash: "t1", time: "2025-04-05T00:00:00Z", wallet: "W", sold: leg("USDC", 10, 1), bought: leg("JUP", 10, 1) },
      { id: "2", txHash: "t2", time: "2025-04-06T00:00:00Z", wallet: "W", sold: leg("USDC", 30, 1), bought: leg("JUP", 10, 3) },
      { id: "3", txHash: "t3", time: "2025-07-01T00:00:00Z", wallet: "W", sold: leg("JUP", 20, 2), bought: leg("USDC", 40, 1) },
    ];
    const rates: RateSeries = [[0, 80]];
    const jup = buildTree(computeReport(swaps, rates, "2025-26", [{ mint: "USDC", inrPerToken: 80 }])).find((t) => t.mint === "JUP")!;
    expect(jup).toMatchObject({ level: "token", sales: 1, amount: 20, costInr: 3200, considerationInr: 3200, incomeInr: 800, lossInr: -800 });
    const sale = jup.children![0];
    expect(sale).toMatchObject({ level: "sale", label: "Sold 2025-07-01", txHash: "t3", costInr: 3200, considerationInr: 3200, incomeInr: 800, lossInr: -800, acquiredOn: null });
    expect(sale.children!.map((l) => [l.acquiredOn, l.costInr, l.considerationInr, l.incomeInr, l.lossInr])).toEqual([
      ["2025-04-05", 800, 1600, 800, 0],
      ["2025-04-06", 2400, 1600, 0, -800],
    ]);
  });
});
