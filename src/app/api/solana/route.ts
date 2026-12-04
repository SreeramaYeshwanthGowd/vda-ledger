import type { NextRequest } from "next/server";
import { rateLimited } from "@/lib/ratelimit";
import { anchorTx, isSignature, rpc } from "@/lib/solana-rpc";

/**
 * Thin Solana RPC proxy for the two calls the browser needs, so a private RPC URL
 * (SOLANA_RPC_URL) can be used without exposing it:
 *   GET /api/solana?op=blockhash            -> { blockhash, lastValidBlockHeight }
 *   GET /api/solana?op=tx&sig=<signature>   -> AnchorTx
 * Rate-limited per IP like the other routes, so the RPC key behind it can't be drained.
 */
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const op = p.get("op");
  const sig = p.get("sig") ?? "";
  if (op !== "blockhash" && op !== "tx") return Response.json({ error: "Unknown op." }, { status: 400 });
  if (op === "tx" && !isSignature(sig)) return Response.json({ error: "That isn't a Solana transaction signature." }, { status: 400 });
  if (rateLimited(req, "solana")) return Response.json({ error: "Too many requests from this network. Try again in an hour." }, { status: 429 });

  try {
    if (op === "blockhash") {
      const r = await rpc<{ value: { blockhash: string; lastValidBlockHeight: number } }>("getLatestBlockhash", [{ commitment: "finalized" }]);
      return Response.json(r.value);
    }
    const tx = await anchorTx(sig);
    if (!tx) return Response.json({ error: "Transaction not found yet. Try again in a minute." }, { status: 404 });
    return Response.json(tx);
  } catch (e) {
    console.error(e);
    return Response.json({ error: "Couldn't reach Solana just now. Try again in a minute." }, { status: 502 });
  }
}
