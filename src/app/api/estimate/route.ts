import type { NextRequest } from "next/server";
import { CoingeckoError } from "@/lib/coingecko";
import { rateLimited } from "@/lib/ratelimit";
import { isAddress, loadEstimates, MAX_WALLETS } from "@/lib/report-data";

export const maxDuration = 60;

const MAX_MINTS = 40;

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
  if ([from, to, first].some((d) => Number.isNaN(d.getTime())) || from >= to) {
    return Response.json({ error: "Bad date range." }, { status: 400 });
  }
  if (rateLimited(req, "estimate")) return Response.json({ error: "Too many requests from this network. Try again in an hour." }, { status: 429 });

  try {
    return Response.json(await loadEstimates(wallets, mints, from, to, first));
  } catch (e) {
    console.error(e);
    const status = e instanceof CoingeckoError && e.status >= 400 && e.status !== 401 && e.status !== 403 ? e.status : 502;
    return Response.json({ error: e instanceof Error ? e.message : "Could not estimate prices." }, { status });
  }
}
