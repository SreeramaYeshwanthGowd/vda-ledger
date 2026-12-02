import type { NextRequest } from "next/server";
import bs58 from "bs58";
import { CoingeckoError, coinInrSeries, tokenUsdOn, usdInrRates, walletTransfersIn } from "@/lib/coingecko";
import { planEstimates, type Estimate } from "@/lib/estimate";
import { USDC, USDT, WSOL } from "@/lib/normalize";
import { rateAt } from "@/lib/tax";

export const maxDuration = 60;

const MAX_MINTS = 25;
const LISTED: Record<string, string> = { [WSOL]: "solana", [USDC]: "usd-coin", [USDT]: "tether" };

const isAddress = (a: string) => {
  try {
    return bs58.decode(a).length === 32;
  } catch {
    return false;
  }
};

/**
 * GET /api/estimate?wallets=a,b&mints=m1,m2&from=ISO&to=ISO
 * Estimates the purchase price (INR per token) of tokens sold without a known cost,
 * from the market price when each token arrived in the wallet (see src/lib/estimate.ts).
 */
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const wallets = (p.get("wallets") ?? "").split(",").filter(Boolean);
  const mints = [...new Set((p.get("mints") ?? "").split(",").filter(Boolean))].slice(0, MAX_MINTS);
  const from = new Date(p.get("from") ?? "");
  const to = new Date(p.get("to") ?? "");
  if (!wallets.length || wallets.length > 3 || !wallets.every(isAddress) || !mints.every(isAddress)) {
    return Response.json({ error: "Bad wallet or token address." }, { status: 400 });
  }
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from >= to) {
    return Response.json({ error: "Bad date range." }, { status: 400 });
  }

  try {
    const [transfers, usdInr] = await Promise.all([
      Promise.all(wallets.map((w) => walletTransfersIn(w, from, to))).then((all) => all.flat()),
      usdInrRates(from, to),
    ]);
    const wanted = new Set(mints);
    const arrivals = transfers
      .filter((t) => wanted.has(t.attributes.token_address))
      .map((t) => ({ mint: t.attributes.token_address, time: t.attributes.block_timestamp, txHash: t.attributes.tx_hash }));
    const plans = planEstimates(mints, arrivals, from.toISOString());

    const listedSeries = new Map<string, Promise<[number, number][]>>();
    const seriesFor = (id: string) => {
      if (!listedSeries.has(id)) listedSeries.set(id, coinInrSeries(id, from, to));
      return listedSeries.get(id)!;
    };

    const estimates: Estimate[] = await Promise.all(
      plans.map(async (plan) => {
        const at = new Date(plan.at);
        const coinId = LISTED[plan.mint];
        let inrPerToken: number | null = null;
        if (coinId) {
          inrPerToken = rateAt(await seriesFor(coinId), at.getTime());
        } else {
          const usd = await tokenUsdOn(plan.mint, at);
          inrPerToken = usd === null ? null : usd * rateAt(usdInr, at.getTime());
        }
        return { ...plan, inrPerToken };
      }),
    );
    return Response.json({ estimates });
  } catch (e) {
    console.error(e);
    const status = e instanceof CoingeckoError && e.status >= 400 && e.status !== 401 && e.status !== 403 ? e.status : 502;
    return Response.json({ error: e instanceof Error ? e.message : "Could not estimate prices." }, { status });
  }
}
