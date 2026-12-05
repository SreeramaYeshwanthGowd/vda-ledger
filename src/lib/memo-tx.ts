import { PublicKey, Transaction, TransactionInstruction } from "@solana/web3.js";
import { Buffer } from "buffer";
import { MEMO_PROGRAM_ID } from "./anchor";

// The memo transaction, shared by the website (signed in the browser) and the blink's "Record on Solana" (built on the
// server, signed in the user's wallet). Unsigned here: only the wallet can sign it.

/** An unsigned transaction with one Memo instruction, signed and paid by `owner`. */
export function buildMemoTx(owner: string, memo: string, blockhash: string, lastValidBlockHeight: number): Uint8Array {
  const payer = new PublicKey(owner);
  const tx = new Transaction({ feePayer: payer, blockhash, lastValidBlockHeight });
  tx.add(
    new TransactionInstruction({
      programId: new PublicKey(MEMO_PROGRAM_ID),
      keys: [{ pubkey: payer, isSigner: true, isWritable: false }],
      data: Buffer.from(memo, "utf8"),
    }),
  );
  return new Uint8Array(tx.serialize({ requireAllSignatures: false, verifySignatures: false }));
}
