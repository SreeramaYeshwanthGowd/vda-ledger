import { describe, expect, it } from "vitest";
import { Keypair, Transaction } from "@solana/web3.js";
import { buildMemoTx } from "./wallet";
import { anchorMemo, MEMO_PROGRAM_ID } from "./anchor";

describe("buildMemoTx", () => {
  it("builds one memo instruction, signed and paid by the wallet", () => {
    const owner = Keypair.generate();
    const memo = anchorMemo("2026-27", "c".repeat(64));
    const bytes = buildMemoTx(owner.publicKey.toBase58(), memo, "EETubP5AKHgjPAhzPAFcb8BAY1hMH639CWCFTqi3hq1k", 100);
    const tx = Transaction.from(bytes);

    expect(tx.feePayer?.toBase58()).toBe(owner.publicKey.toBase58());
    expect(tx.instructions).toHaveLength(1);
    expect(tx.instructions[0].programId.toBase58()).toBe(MEMO_PROGRAM_ID);
    expect(Buffer.from(tx.instructions[0].data).toString("utf8")).toBe(memo);
    expect(tx.instructions[0].keys[0]).toMatchObject({ isSigner: true }); // the fee payer is always writable on the wire

    // The wallet can sign it and the signature verifies.
    tx.sign(owner);
    expect(tx.verifySignatures()).toBe(true);
    expect(bytes.length).toBeLessThan(300);
  });
});
