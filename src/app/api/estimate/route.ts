import type { NextRequest } from "next/server";
import { CoingeckoError, failureMessage } from "@/lib/coingecko";
import { rateLimited } from "@/lib/ratelimit";
import { isAddress, loadEstimates, MAX_WALLETS } from "@/lib/report-data";

export const maxDuration = 60;

const MAX_MINTS = 40;
const DAY_MS = 86_400_000;
/** 3 x 365 days of history (the most the form offers) plus a 366-day financial year. */
const MAX_SPAN_MS = (3 * 365 + 366) * DAY_MS;
const CLOCK_SLACK_MS = 5 * 60_000;

/**
 * GET /api/estimate?wallets=a,b&mints=m1,m2&from=ISO&to=ISO&first=ISO
 * Market evidence for tokens sold without a known purchase. See Estimates in src/lib/tax.ts.
 */
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const wallets = (p.get("wallets") ?? "").split(",").filter(Boolean);
  const mints = [...new Set((p.get("mints") ?? "").split(",").filter(Boolean))].slice(0, MAX_MINTS);
  const from = new Date(p.get("from") ?? "");
  const to = new Date(p.get("to") ?? "");
  const first = new Date(p.get("first") ?? p.get("from") ?? "");
  if (!wallets.length || wallets.length > MAX_WALLETS || !wallets.every(isAddress) || !mints.length || !mints.every(isAddress)) {
    return Response.json({ error: "Bad wallet or token address." }, { status: 400 });
  }
  // Only ranges a report can ask for: at most 3 years of history before a financial year plus the year itself, ending
  // by now (a few minutes' slack for clocks), with the first activity inside. Anything else would spend one Coingecko
  // call per 30 days for nothing.
  if (
    [from, to, first].some((d) => Number.isNaN(d.getTime())) ||
    from >= to ||
    to.getTime() - from.getTime() > MAX_SPAN_MS ||
    to.getTime() > Date.now() + CLOCK_SLACK_MS ||
    first < from ||
    first > to
  ) {
    return Response.json({ error: "Bad date range." }, { status: 400 });
  }
  if (rateLimited(req, "estimate")) return Response.json({ error: "Too many requests from this network. Try again in an hour." }, { status: 429 });

  try {
    return Response.json(await loadEstimates(wallets, mints, from, to, first));
  } catch (e) {
    console.error(e);
    const status = e instanceof CoingeckoError && e.status >= 400 && e.status !== 401 && e.status !== 403 ? e.status : 502;
    return Response.json({ error: failureMessage(e) }, { status });
  }
}
