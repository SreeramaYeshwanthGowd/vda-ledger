import type { NextRequest } from "next/server";
import bs58 from "bs58";
import { CoingeckoError, coinInrSeries, tokenUsdDaily, usdInrRates, walletTransfersIn } from "@/lib/coingecko";
import { USDC, USDT, WSOL } from "@/lib/normalize";
import { rateAt, type RateSeries } from "@/lib/tax";
import { rateLimited } from "@/lib/ratelimit";

export const maxDuration = 60;

const MAX_MINTS = 40;
const LISTED: Record<string, string> = { [WSOL]: "solana", [USDC]: "usd-coin", [USDT]: "tether" };

const isAddress = (a: string) => {
  try {
    return bs58.decode(a).length === 32;
  } catch {
    return false;
  }
};

export interface EstimateResponse {
  /** every incoming transfer of the requested tokens, priced in INR on its arrival day */
  lots: { mint: string; time: string; amount: number; inrPerToken: number; txHash: string }[];
  /** daily INR prices per token, for the safe fallback in tax.ts */
  series: Record<string, RateSeries>;
  /** earliest of the first swap (from the client) and the first incoming transfer */
  firstActivity: string;
}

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
  if (!wallets.length || wallets.length > 3 || !wallets.every(isAddress) || !mints.length || !mints.every(isAddress)) {
    return Response.json({ error: "Bad wallet or token address." }, { status: 400 });
  }
  if ([from, to, first].some((d) => Number.isNaN(d.getTime())) || from >= to) {
    return Response.json({ error: "Bad date range." }, { status: 400 });
  }
  if (rateLimited(req, "estimate")) return Response.json({ error: "Too many requests from this network. Try again in an hour." }, { status: 429 });

  try {
    const [transfers, usdInr] = await Promise.all([
      Promise.all(wallets.map((w) => walletTransfersIn(w, from, to))).then((all) => all.flat()),
      usdInrRates(from, to),
    ]);

    // One daily INR series per token: listed coins directly, onchain tokens from USD candles.
    const series: Record<string, RateSeries> = {};
    await Promise.all(
      mints.map(async (mint) => {
        const coinId = LISTED[mint];
        const s = coinId
          ? await coinInrSeries(coinId, from, to)
          : (await tokenUsdDaily(mint, from, to)).map(([t, usd]) => [t, usd * rateAt(usdInr, t)] as [number, number]);
        if (s.length) series[mint] = s;
      }),
    );

    const wanted = new Set(mints);
    const own = new Set(wallets);
    const lots: EstimateResponse["lots"] = [];
    let firstMs = first.getTime();
    for (const t of transfers) {
      const a = t.attributes;
      const ms = Date.parse(a.block_timestamp);
      firstMs = Math.min(firstMs, ms);
      const amount = Number(a.amount ?? 0);
      const s = series[a.token_address];
      if (!wanted.has(a.token_address) || !(amount > 0) || !s) continue;
      // Moving tokens between your own wallets isn't a purchase: their cost is already in the history.
      if (a.from_address && own.has(a.from_address)) continue;
      lots.push({ mint: a.token_address, time: a.block_timestamp, amount, inrPerToken: rateAt(s, ms), txHash: a.tx_hash });
    }

    const body: EstimateResponse = { lots, series, firstActivity: new Date(firstMs).toISOString() };
    return Response.json(body);
  } catch (e) {
    console.error(e);
    const status = e instanceof CoingeckoError && e.status >= 400 && e.status !== 401 && e.status !== 403 ? e.status : 502;
    return Response.json({ error: e instanceof Error ? e.message : "Could not estimate prices." }, { status });
  }
}
