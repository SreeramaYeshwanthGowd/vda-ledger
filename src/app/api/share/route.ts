import { after, type NextRequest } from "next/server";
import { recordShare } from "@/lib/stats";
import { signedQuery } from "@/lib/actions";
import { count, inr } from "@/lib/format";
import { rateLimited } from "@/lib/ratelimit";
import { buildReport, isAddress } from "@/lib/report-data";
import { fyError } from "@/lib/tax";

export const maxDuration = 60;

/**
 * Works the report out on the server (estimates included) and signs the result, so the shared
 * card shows numbers this server produced, not ones typed into a URL. `list`: also put it on the
 * public /stats page, which only happens when the owner ticks the box (POST).
 */
async function prepare(req: NextRequest, wallet: string, fy: string, list: boolean): Promise<Response> {
  if (!isAddress(wallet)) return Response.json({ error: "Bad wallet address." }, { status: 400 });
  const badFy = fyError(fy);
  if (badFy) return Response.json({ error: badFy }, { status: 400 });
  if (rateLimited(req, "share")) return Response.json({ error: "Too many shares from this network. Try again in an hour." }, { status: 429 });
  try {
    const { report } = await buildReport([wallet], fy);
    const t = report.totals;
    const url = `${req.nextUrl.origin}/share?${await signedQuery({ fy, taxInr: t.totalTaxInr, gainsInr: t.incomeInr, swaps: report.swapsInYear, wallet })}`;
    const text =
      t.totalTaxInr > 0
        ? `My Solana trades for FY ${fy}: about ${inr(t.totalTaxInr)} in tax under India's 30% rule, from ${count(report.swapsInYear, "swap")}. Check yours:`
        : `My Solana trades for FY ${fy}: no tax due on ${count(report.swapsInYear, "swap")}. Check yours:`;
    if (list) after(() => recordShare({ wallet, fy, taxInr: Math.round(t.totalTaxInr), url }));
    return Response.json({ url, text });
  } catch (e) {
    console.error(e);
    return Response.json({ error: "Couldn't prepare the card. Try again in a minute." }, { status: 502 });
  }
}

/** GET /api/share?wallet=…&fy=…  ->  { url, text }. Lists nothing. */
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  return prepare(req, p.get("wallet") ?? "", p.get("fy") ?? "", false);
}

/** POST { wallet, fy }  ->  { url, text }, and the result is listed on /stats: the owner asked for that. */
export async function POST(req: NextRequest) {
  let body: { wallet?: unknown; fy?: unknown } = {};
  try {
    body = await req.json();
  } catch {}
  return prepare(req, String(body.wallet ?? ""), String(body.fy ?? ""), true);
}
