import type { NextRequest } from "next/server";
import { parseAnchorMemo } from "@/lib/anchor";
import { rateLimited } from "@/lib/ratelimit";
import { anchorTx, isSignature } from "@/lib/solana-rpc";
import { recordProof } from "@/lib/stats";

/**
 * POST { signature }: lists an on-chain proof on /stats. Nothing is taken on trust: the transaction
 * is read from Solana and must have succeeded and carry a VDA Ledger memo; the wallet shown is its signer.
 */
export async function POST(req: NextRequest) {
  let sig = "";
  try {
    sig = String((await req.json()).signature ?? "");
  } catch {}
  if (!isSignature(sig)) return Response.json({ error: "That isn't a Solana transaction signature." }, { status: 400 });
  if (rateLimited(req, "proof")) return Response.json({ error: "Too many requests." }, { status: 429 });

  // A just-sent transaction can take a few seconds to be readable.
  let tx = null;
  for (let attempt = 0; attempt < 5 && !tx; attempt++) {
    tx = await anchorTx(sig).catch(() => null);
    if (!tx) await new Promise((r) => setTimeout(r, 2000));
  }
  if (!tx) return Response.json({ error: "Transaction not found yet." }, { status: 404 });
  const memo = tx.memo ? parseAnchorMemo(tx.memo) : null;
  if (!tx.ok || !memo || !tx.signers.length) return Response.json({ error: "Not a VDA Ledger proof." }, { status: 422 });

  const added = await recordProof({ signature: sig, wallet: tx.signers[0], fy: memo.fy, blockTime: tx.blockTime });
  return Response.json({ listed: true, new: added });
}
