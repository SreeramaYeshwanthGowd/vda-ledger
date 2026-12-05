import { after, type NextRequest } from "next/server";
import { recordReport } from "@/lib/stats";
import { CoingeckoError, failureMessage } from "@/lib/coingecko";
import { rateLimited } from "@/lib/ratelimit";
import { asOfError, fyError } from "@/lib/tax";
import { isAddress, loadReportData, MAX_WALLETS } from "@/lib/report-data";

export const maxDuration = 60;

/**
 * GET /api/report?wallets=addr1,addr2&fy=2025-26&history=1[&asof=ISO]
 * Returns every swap from `history` years before the financial year up to its end,
 * plus USD/INR rates. The tax itself is computed in the browser (src/lib/tax.ts).
 */
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const fy = p.get("fy") ?? "";
  const wallets = [...new Set((p.get("wallets") ?? "").split(",").map((w) => w.trim()).filter(Boolean))];
  const historyYears = Math.min(3, Math.max(0, Number(p.get("history") ?? "1") || 0));

  const badFy = fyError(fy);
  if (badFy) return Response.json({ error: badFy }, { status: 400 });
  // ?asof=<ISO>: the report as it stood then (a blink record's time), so the same ITR file comes back.
  const asOf = p.get("asof");
  const badAsOf = asOf ? asOfError(asOf, fy) : null;
  if (badAsOf) return Response.json({ error: badAsOf }, { status: 400 });
  if (!wallets.length) return Response.json({ error: "Add a Solana wallet address." }, { status: 400 });
  if (wallets.length > MAX_WALLETS) return Response.json({ error: `Up to ${MAX_WALLETS} wallets at a time.` }, { status: 400 });
  const bad = wallets.find((w) => !isAddress(w));
  if (bad) return Response.json({ error: `That doesn't look like a Solana address: ${bad}` }, { status: 400 });

  if (rateLimited(req, "report")) return Response.json({ error: "Too many reports from this network. Try again in an hour." }, { status: 429 });

  try {
    const data = await loadReportData(wallets, fy, historyYears, undefined, asOf ? new Date(asOf) : undefined);
    after(() => recordReport("web", wallets));
    return Response.json(data);
  } catch (e) {
    const status = e instanceof CoingeckoError ? (e.status === 401 || e.status === 403 ? 502 : e.status) : 500;
    console.error(e);
    return Response.json({ error: failureMessage(e) }, { status: status >= 400 ? status : 500 });
  }
}
