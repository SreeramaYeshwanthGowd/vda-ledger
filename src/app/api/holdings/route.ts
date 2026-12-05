import type { NextRequest } from "next/server";
import { CoingeckoError } from "@/lib/coingecko";
import { rateLimited } from "@/lib/ratelimit";
import { isAddress, loadHoldings, MAX_WALLETS } from "@/lib/report-data";

export const maxDuration = 30;

/**
 * GET /api/holdings?wallets=a,b[&first=m1,m2]
 * What the wallets hold right now, with today's prices. The browser matches it against the
 * report's unsold purchases to show the tax if everything were sold today (src/lib/holdings.ts).
 */
export async function GET(req: NextRequest) {
  const wallets = [...new Set((req.nextUrl.searchParams.get("wallets") ?? "").split(",").map((w) => w.trim()).filter(Boolean))];
  if (!wallets.length || wallets.length > MAX_WALLETS || !wallets.every(isAddress)) return Response.json({ error: "Bad wallet address." }, { status: 400 });
  if (rateLimited(req, "holdings")) return Response.json({ error: "Too many requests from this network. Try again in an hour." }, { status: 429 });

  // ?first=m1,m2: tokens to price before the rest (the report's unsold purchases), so the 150 that get priced count.
  const first = (req.nextUrl.searchParams.get("first") ?? "").split(",").filter(isAddress).slice(0, 150);
  try {
    return Response.json(first.length ? await loadHoldings(wallets, first) : await loadHoldings(wallets));
  } catch (e) {
    console.error(e);
    const status = e instanceof CoingeckoError && e.status >= 400 && e.status !== 401 && e.status !== 403 ? e.status : 502;
    return Response.json({ error: "Couldn't read what the wallet holds right now." }, { status });
  }
}
