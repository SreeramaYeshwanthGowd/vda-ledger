import type { NextRequest } from "next/server";
import { actionError, actionJson, cardUrl, preflight, type Action } from "@/lib/actions";
import { parseAnchorMemo, type AnchorTx } from "@/lib/anchor";
import { istTime } from "@/lib/format";
import { isAddress } from "@/lib/address";
import { rateLimited } from "@/lib/ratelimit";
import { anchorTx, isSignature } from "@/lib/solana-rpc";
import { recordProof } from "@/lib/stats";
import { asOfError, fyError } from "@/lib/tax";

export const maxDuration = 30;

/** Reads of a just-sent transaction: one every 2 s, five in all (about 10 s), before answering "waiting to confirm". */
const TRIES = 5;
const EVERY_MS = 2_000;

async function readBack(sig: string): Promise<AnchorTx | null> {
  for (let i = 0; i < TRIES; i++) {
    const tx = await anchorTx(sig).catch(() => null);
    if (tx) return tx;
    if (i < TRIES - 1) await new Promise((r) => setTimeout(r, EVERY_MS));
  }
  return null;
}

/**
 * The callback after "Record on Solana" (the record route's `links.next`, type "post"). The blink client POSTs
 * { account, signature } once the wallet has sent the memo transaction; this reads it back from Solana, and only when
 * Solana has it, a successful VDA Ledger memo for the year signed by `account`, lists it on /stats and answers
 * "Recorded on Solana" with the /verify link. Not there yet: "Sent, waiting for Solana to confirm" with Check again,
 * a post button whose POST carries only { account }, so the signature rides in its href (`sig`). Signs nothing.
 */
export async function POST(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const fy = p.get("fy") ?? "";
  const badFy = fyError(fy);
  if (badFy) return actionError(badFy);
  const asOf = p.get("asof") ?? undefined;
  if (asOf && asOfError(asOf, fy)) return actionError(asOfError(asOf, fy)!);
  let body: { account?: unknown; signature?: unknown } = {};
  try {
    body = await req.json();
  } catch {}
  const account = String(body.account ?? "");
  // From links.next the signature is in the body (and the answer is the next card itself); from Check again, in the href.
  const fromCallback = typeof body.signature === "string";
  const sig = fromCallback ? String(body.signature) : (p.get("sig") ?? "");
  if (!isAddress(account)) return actionError("Connect a Solana wallet first.");
  if (!isSignature(sig)) return actionError("That isn't a Solana transaction signature.");
  if (rateLimited(req, "recorded", account)) return actionError("Too many requests for this wallet or network. Try again in an hour.", 429);

  const origin = req.nextUrl.origin;
  const host = req.nextUrl.host;
  const answer = (action: Action) => actionJson(fromCallback ? action : { type: "post", links: { next: { type: "inline", action } } });

  const tx = await readBack(sig);
  if (!tx) {
    return answer({
      type: "action",
      icon: await cardUrl(origin),
      title: "Sent, waiting for Solana to confirm",
      description: "Your wallet sent the record, but Solana hasn't confirmed it yet. That can take a minute when the network is busy: press Check again in a moment.",
      label: "Check again",
      links: { actions: [{ type: "post", label: "Check again", href: `/api/actions/tax/recorded?${new URLSearchParams({ fy, ...(asOf ? { asof: asOf } : {}), sig })}` }] },
    });
  }
  if (!tx.ok) return actionError("Solana says this transaction failed, so nothing was recorded. Press Record on Solana again.");
  const memo = tx.memo ? parseAnchorMemo(tx.memo) : null;
  if (!memo || memo.fy !== fy || !tx.signers.includes(account)) return actionError(`This transaction isn't a VDA Ledger record for FY ${fy} signed by this wallet.`);

  await recordProof({ signature: sig, wallet: account, fy, blockTime: tx.blockTime });
  const exact = asOf ? `${host}/?${new URLSearchParams({ wallet: account, fy, asof: asOf, sha: memo.sha256 })}` : null;
  return answer({
    type: "completed",
    icon: await cardUrl(origin),
    title: "Recorded on Solana",
    description: [
      `Your wallet signed the fingerprint (SHA-256) of your FY ${fy} ITR file${asOf ? `, as worked out at ${istTime(asOf)}` : ""}.`,
      `Anyone can check it at ${host}/verify?tx=${sig}.`,
      exact ? `To download that exact file: ${exact}` : "",
    ]
      .filter(Boolean)
      .join(" "),
    label: "Recorded",
  });
}

export const OPTIONS = preflight;
