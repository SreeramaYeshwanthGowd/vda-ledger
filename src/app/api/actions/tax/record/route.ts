import { Buffer } from "buffer";
import type { NextRequest } from "next/server";
import { actionError, actionJson, cardUrl, preflight, type Action } from "@/lib/actions";
import { anchorMemo } from "@/lib/anchor";
import { BUDGET_MS, complete, press, type CardSummary } from "@/lib/blink";
import { count } from "@/lib/format";
import { buildMemoTx } from "@/lib/memo-tx";
import { rateLimited } from "@/lib/ratelimit";
import { buildReport, isAddress } from "@/lib/report-data";
import { resultStore } from "@/lib/result-store";
import { rpc } from "@/lib/solana-rpc";
import { asOfError, fyError } from "@/lib/tax";

export const maxDuration = 60;

// Reports being worked out on this instance for a record press that found no stored result.
const runs = new Map<string, Promise<CardSummary>>();

/**
 * "Record on Solana" on the blink's result card. POST { account } answers with an unsigned transaction: one Memo
 * instruction, `vda-ledger:v1:fy=<year>:sha256=<SHA-256 of the ITR file>`, paid and signed by `account`. The wallet shows
 * it and the user decides; the server never signs or sends anything. /verify checks the record against the file.
 */
export async function POST(req: NextRequest) {
  const origin = req.nextUrl.origin;
  const fy = req.nextUrl.searchParams.get("fy") ?? "";
  const badFy = fyError(fy);
  if (badFy) return actionError(badFy);
  let account = "";
  try {
    account = String((await req.json()).account ?? "");
  } catch {}
  if (!isAddress(account)) return actionError("Connect a Solana wallet first.");
  // ?asof=: the card's report time, so the record names the file the card was worked out from (see resultAction).
  const asOf = req.nextUrl.searchParams.get("asof") ?? undefined;
  const badAsOf = asOf ? asOfError(asOf, fy) : null;
  if (badAsOf) return actionError(badAsOf);
  if (rateLimited(req, "record")) return actionError("Too many requests from this network. Try again in an hour.", 429);

  try {
    // Usually the result the card was built from is in the store; else work it out again as of the card's time (same
    // budget as the card).
    const build = () => (asOf ? buildReport([account], fy, 1, new Date(asOf)) : buildReport([account], fy));
    const pressed = await press(`${account}:${fy}`, runs, resultStore, build, BUDGET_MS, { asOf });
    if (pressed.kind === "working") return actionError("Still reading this wallet's swaps. Press Check again first, then Record on Solana.");
    const { summary } = pressed;
    if (summary.swapsInYear === 0) return actionError(`There are no swaps in FY ${fy} to record.`);
    if (!complete(summary))
      return actionError(`Prices for ${count(summary.failedMints, "token")} couldn't be loaded just now, so this result can't be recorded yet. Check again in a minute.`);
    if (!summary.csvSha256) return actionError("Press Check again first, then Record on Solana.");
    const { value } = await rpc<{ value: { blockhash: string; lastValidBlockHeight: number } }>("getLatestBlockhash", [{ commitment: "finalized" }]);
    const transaction = Buffer.from(buildMemoTx(account, anchorMemo(fy, summary.csvSha256), value.blockhash, value.lastValidBlockHeight)).toString("base64");
    const done: Action = {
      type: "completed",
      icon: await cardUrl(origin),
      title: "Recorded on Solana",
      description: `Your wallet signed a memo with the fingerprint (SHA-256) of your FY ${fy} ITR file. Anyone can check it: open the full report, download the ITR file, and drop it with this transaction on vda-ledger.vercel.app/verify.`,
      label: "Recorded",
    };
    return actionJson({
      type: "transaction",
      transaction,
      message: `Records the fingerprint of your FY ${fy} ITR file on Solana, signed by your wallet. Network fee about 0.000005 SOL; no other funds move.`,
      links: { next: { type: "inline", action: done } },
    });
  } catch (e) {
    console.error(e);
    return actionError("Couldn't prepare the transaction just now. Try again in a minute.", 500);
  }
}

export const OPTIONS = preflight;
