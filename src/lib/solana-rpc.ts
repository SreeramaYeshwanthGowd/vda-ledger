import "server-only";
import bs58 from "bs58";
import { MEMO_PROGRAM_ID, type AnchorTx } from "./anchor";

// Solana RPC calls made from the server, so a private RPC URL (SOLANA_RPC_URL) stays private.

const RPC = process.env.SOLANA_RPC_URL ?? "https://api.mainnet-beta.solana.com";

export async function rpc<T>(method: string, params: unknown[]): Promise<T> {
  const res = await fetch(RPC, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    cache: "no-store",
  });
  const body = await res.json();
  if (body.error) throw new Error(body.error.message ?? "Solana RPC error");
  return body.result as T;
}

interface ParsedTx {
  slot: number;
  blockTime: number | null;
  meta: { err: unknown } | null;
  transaction: {
    message: {
      accountKeys: { pubkey: string; signer: boolean }[];
      instructions: { programId: string; parsed?: unknown }[];
    };
  };
}

export function isSignature(sig: string): boolean {
  try {
    return bs58.decode(sig).length === 64;
  } catch {
    return false;
  }
}

/** A transaction as the /verify page and /stats need it: memo, signers, time. Null if not found yet. */
export async function anchorTx(sig: string): Promise<AnchorTx | null> {
  const tx = await rpc<ParsedTx | null>("getTransaction", [sig, { encoding: "jsonParsed", maxSupportedTransactionVersion: 1, commitment: "confirmed" }]);
  if (!tx) return null;
  const memoIx = tx.transaction.message.instructions.find((i) => i.programId === MEMO_PROGRAM_ID);
  return {
    signature: sig,
    memo: typeof memoIx?.parsed === "string" ? memoIx.parsed : null,
    signers: tx.transaction.message.accountKeys.filter((k) => k.signer).map((k) => k.pubkey),
    blockTime: tx.blockTime,
    slot: tx.slot,
    ok: tx.meta?.err == null,
  };
}
