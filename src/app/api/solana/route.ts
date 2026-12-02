import type { NextRequest } from "next/server";
import { anchorTx, isSignature, rpc } from "@/lib/solana-rpc";

/**
 * Thin Solana RPC proxy for the two calls the browser needs, so a private RPC URL
 * (SOLANA_RPC_URL) can be used without exposing it:
 *   GET /api/solana?op=blockhash            -> { blockhash, lastValidBlockHeight }
 *   GET /api/solana?op=tx&sig=<signature>   -> AnchorTx
 */
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  try {
    if (p.get("op") === "blockhash") {
      const r = await rpc<{ value: { blockhash: string; lastValidBlockHeight: number } }>("getLatestBlockhash", [{ commitment: "finalized" }]);
      return Response.json(r.value);
    }
    if (p.get("op") === "tx") {
      const sig = p.get("sig") ?? "";
      if (!isSignature(sig)) return Response.json({ error: "That isn't a Solana transaction signature." }, { status: 400 });
      const tx = await anchorTx(sig);
      if (!tx) return Response.json({ error: "Transaction not found yet. Try again in a minute." }, { status: 404 });
      return Response.json(tx);
    }
    return Response.json({ error: "Unknown op." }, { status: 400 });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Solana RPC error" }, { status: 502 });
  }
}
