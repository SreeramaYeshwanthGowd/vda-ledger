import type { NextRequest } from "next/server";
import bs58 from "bs58";
import { MEMO_PROGRAM_ID, type AnchorTx } from "@/lib/anchor";

/**
 * Thin Solana RPC proxy for the two calls the browser needs, so a private RPC URL
 * (SOLANA_RPC_URL) can be used without exposing it:
 *   GET /api/solana?op=blockhash            -> { blockhash, lastValidBlockHeight }
 *   GET /api/solana?op=tx&sig=<signature>   -> AnchorTx
 */
const RPC = process.env.SOLANA_RPC_URL ?? "https://api.mainnet-beta.solana.com";

async function rpc<T>(method: string, params: unknown[]): Promise<T> {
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
  meta: { err: unknown; logMessages?: string[] } | null;
  transaction: {
    signatures: string[];
    message: {
      accountKeys: { pubkey: string; signer: boolean }[];
      instructions: { programId: string; parsed?: unknown }[];
    };
  };
}

export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  try {
    if (p.get("op") === "blockhash") {
      const r = await rpc<{ value: { blockhash: string; lastValidBlockHeight: number } }>("getLatestBlockhash", [{ commitment: "finalized" }]);
      return Response.json(r.value);
    }
    if (p.get("op") === "tx") {
      const sig = p.get("sig") ?? "";
      let valid = false;
      try {
        valid = bs58.decode(sig).length === 64;
      } catch {}
      if (!valid) return Response.json({ error: "That isn't a Solana transaction signature." }, { status: 400 });
      const tx = await rpc<ParsedTx | null>("getTransaction", [sig, { encoding: "jsonParsed", maxSupportedTransactionVersion: 1, commitment: "confirmed" }]);
      if (!tx) return Response.json({ error: "Transaction not found yet. Try again in a minute." }, { status: 404 });
      const memoIx = tx.transaction.message.instructions.find((i) => i.programId === MEMO_PROGRAM_ID);
      const out: AnchorTx = {
        signature: sig,
        memo: typeof memoIx?.parsed === "string" ? memoIx.parsed : null,
        signers: tx.transaction.message.accountKeys.filter((k) => k.signer).map((k) => k.pubkey),
        blockTime: tx.blockTime,
        slot: tx.slot,
        ok: tx.meta?.err == null,
      };
      return Response.json(out);
    }
    return Response.json({ error: "Unknown op." }, { status: 400 });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Solana RPC error" }, { status: 502 });
  }
}
