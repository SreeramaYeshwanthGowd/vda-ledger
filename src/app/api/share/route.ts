import { after, type NextRequest } from "next/server";
import { recordShare } from "@/lib/stats";
import { signedQuery } from "@/lib/actions";
import { count, inr } from "@/lib/format";
import { rateLimited } from "@/lib/ratelimit";
import { buildReport, isAddress } from "@/lib/report-data";
import { fyError } from "@/lib/tax";

export const maxDuration = 60;

/**
 * GET /api/share?wallet=…&fy=…  ->  { url, text }
 * Works the report out on the server (estimates included) and signs the result, so the shared
 * card shows numbers this server produced, not ones typed into a URL.
 */
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const wallet = p.get("wallet") ?? "";
  const fy = p.get("fy") ?? "";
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
    after(() => recordShare({ wallet, fy, taxInr: Math.round(t.totalTaxInr), url }));
    return Response.json({ url, text });
  } catch (e) {
    console.error(e);
    return Response.json({ error: "Couldn't prepare the card. Try again in a minute." }, { status: 502 });
  }
}
