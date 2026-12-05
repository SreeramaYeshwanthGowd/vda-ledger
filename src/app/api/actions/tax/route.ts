import { after, type NextRequest } from "next/server";
import { recordReport } from "@/lib/stats";
import { actionError, actionJson, cardUrl, preflight, type Action } from "@/lib/actions";
import { BUDGET_MS, press, resultAction, workingAction, type CardSummary } from "@/lib/blink";
import { resultStore } from "@/lib/result-store";
import { CoingeckoError } from "@/lib/coingecko";
import { fyOptions } from "@/lib/format";
import { rateLimited } from "@/lib/ratelimit";
import { buildReport, isAddress } from "@/lib/report-data";
import { fyError, fyOf } from "@/lib/tax";

// The report can keep running after a "still working" answer (see below), up to Vercel's limit.
export const maxDuration = 60;

// Reports being worked out on this instance, by wallet and year, so pressing again joins the run. Finished ones go
// to resultStore (shared across instances when Upstash is set up) for 10 minutes.
const runs = new Map<string, Promise<CardSummary>>();

/**
 * The blink. GET shows the card; POST { account } works out that wallet's tax for the year in
 * `?fy=` and answers with the result as the next card, with a button to the full report. If the
 * report takes longer than BUDGET_MS (a busy wallet's first look), the answer is a card that says
 * so, with "Check again"; the work carries on, and the next press picks up the same run.
 * Checking signs nothing and needs no SOL; the result card's "Record on Solana" (record/route.ts) is the only signature.
 */
export async function GET(req: NextRequest) {
  const origin = req.nextUrl.origin;
  const [current, previous] = fyOptions(fyOf(new Date()), 2);
  const action: Action = {
    type: "action",
    icon: await cardUrl(origin),
    title: "How much crypto tax do you owe in India?",
    description:
      "Every swap on Solana is a taxable sale in India, even token to token, and the profit is taxed at 30%. Connect your wallet to see your tax for the year, with each swap priced at the moment it happened, in rupees at that day's rate. Checking is read-only: nothing is signed and no funds move. Afterwards you can record the result on Solana, if you choose to sign.",
    label: "Check my tax",
    links: {
      actions: [
        { type: "post", label: `FY ${current} so far`, href: `/api/actions/tax?fy=${current}` },
        { type: "post", label: `FY ${previous}`, href: `/api/actions/tax?fy=${previous}` },
      ],
    },
  };
  return actionJson(action);
}

export const OPTIONS = preflight;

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
  if (rateLimited(req, "blink", account)) return actionError("Too many checks for this wallet or network. Try again in an hour.", 429);

  try {
    const pressed = await press(`${account}:${fy}`, runs, resultStore, () => buildReport([account], fy), BUDGET_MS);
    if (pressed.kind === "working") {
      // Keep this instance working until the report is done and stored, so "Check again" finds it on any instance.
      after(() => pressed.work);
      return actionJson({ type: "post", links: { next: { type: "inline", action: await workingAction(origin, fy) } } });
    }
    after(() => recordReport("blink", [account]));
    return actionJson({ type: "post", links: { next: { type: "inline", action: await resultAction(origin, fy, pressed.summary) } } });
  } catch (e) {
    console.error(e);
    const busy = e instanceof CoingeckoError && e.status === 429;
    return actionError(busy ? "The price service is busy. Try again in a minute." : "Couldn't read this wallet's swaps. Try again, or use the website.", 500);
  }
}
