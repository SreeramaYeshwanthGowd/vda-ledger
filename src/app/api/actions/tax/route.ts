import { after, type NextRequest } from "next/server";
import { recordReport } from "@/lib/stats";
import { actionError, actionJson, cardUrl, preflight, type Action } from "@/lib/actions";
import { CoingeckoError } from "@/lib/coingecko";
import { CREDIT_TEXT } from "@/lib/credit";
import { fyOptions, inr, qty } from "@/lib/format";
import { rateLimited } from "@/lib/ratelimit";
import { buildReport, isAddress } from "@/lib/report-data";
import { fyError, fyOf } from "@/lib/tax";

export const maxDuration = 60;

/**
 * The blink. GET shows the card; POST { account } works out that wallet's tax for the year in
 * `?fy=` and answers with the result as the next card, with a button to the full report.
 * Nothing is signed and no SOL is needed.
 */
export async function GET(req: NextRequest) {
  const origin = req.nextUrl.origin;
  const [current, previous] = fyOptions(fyOf(new Date()), 2);
  const action: Action = {
    type: "action",
    icon: await cardUrl(origin),
    title: "How much crypto tax do you owe in India?",
    description:
      "Every swap on Solana is a taxable sale in India, even token to token, and the profit is taxed at 30%. Connect your wallet to see your tax for the year, priced in rupees at the moment of each swap. Read-only: nothing is signed and no funds move.",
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
  if (rateLimited(req, "blink")) return actionError("Too many checks from this network. Try again in an hour.", 429);

  try {
    const { report, estimated, failedMints } = await buildReport([account], fy);
    after(() => recordReport("blink", [account]));
    const t = report.totals;
    const open = { type: "external-link" as const, label: "See every swap and download for ITR", href: `/api/actions/tax/open?fy=${fy}` };
    const estimatedTax = t.incomeFromEstimatedCostInr * 0.3 * 1.04;
    const next: Action =
      report.swapsInYear === 0
        ? {
            type: "action",
            icon: await cardUrl(origin, { fy, taxInr: 0, gainsInr: 0, swaps: 0 }),
            title: `No swaps found in FY ${fy}`,
            description: "We found no trades from this wallet in Solana apps this year, so there's nothing to report. Using another wallet too? Add it on the website.",
            label: "Open VDA Ledger",
            links: { actions: [open] },
          }
        : {
            type: "action",
            icon: await cardUrl(origin, { fy, taxInr: t.totalTaxInr, gainsInr: t.incomeInr, swaps: report.swapsInYear }),
            title: t.totalTaxInr > 0 ? `You owe about ${inr(t.totalTaxInr)} for FY ${fy}` : `No tax due on your swaps in FY ${fy}`,
            description: [
              t.totalTaxInr > 0
                ? `30% of ${inr(t.incomeInr)} in taxable gains from ${qty(report.swapsInYear)} swaps, plus a 4% cess.`
                : `None of your ${qty(report.swapsInYear)} swaps made a gain. They still go in your return, with income of ₹0.`,
              t.ignoredLossInr < 0 ? `${inr(-t.ignoredLossInr)} of losses can't lower it: Indian law doesn't allow that.` : "",
              estimated && estimatedTax >= 1 ? `${inr(estimatedTax)} of it uses estimated purchase prices; type in what you really paid on the website.` : "",
              failedMints > 0
                ? `Prices for ${failedMints} token${failedMints === 1 ? "" : "s"} couldn't be loaded just now, so they count at ₹0 cost and the figure may be high. Check again in a minute.`
                : "",
              `Not tax advice. ${CREDIT_TEXT}.`,
            ]
              .filter(Boolean)
              .join(" "),
            label: "Open the full report",
            links: { actions: [open] },
          };
    return actionJson({ type: "post", links: { next: { type: "inline", action: next } } });
  } catch (e) {
    console.error(e);
    const busy = e instanceof CoingeckoError && e.status === 429;
    return actionError(busy ? "The price service is busy. Try again in a minute." : "Couldn't read this wallet's swaps. Try again, or use the website.", 500);
  }
}
