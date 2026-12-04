import "server-only";
import { coinInrSeries, tokenSymbols, tokenUsdDaily, tokenUsdNow, usdInrRates, walletTrades, walletTransfersIn } from "./coingecko";
import type { HoldingsData } from "./holdings";
import { walletBalances } from "./solana-rpc";
import { suspectTxs, toSwaps, USDC, USDT, WSOL } from "./normalize";
import { chainDeltas } from "./onchain";
import { computeReport, estimateInputs, fyBounds, rateAt, withoutSwapTransfers, type Estimates, type RateSeries, type Swap, type TaxReport } from "./tax";

// Data loading shared by the API routes and the Blink. The website runs the same steps from the
// browser (report first, estimates after) so the user sees the first number sooner.

export const MAX_WALLETS = 3;
const DAY_MS = 86_400_000;

export { isAddress } from "./address";

export interface ReportData {
  fy: string;
  wallets: string[];
  from: string;
  to: string;
  swaps: Swap[];
  rates: RateSeries;
  warnings: string[];
  generatedAt: string;
}

const MAX_PRICED = 150; // 5 price calls; memecoin wallets can hold hundreds of dust tokens

/** What the wallets hold right now, with today's USD prices from Coingecko. See src/lib/holdings.ts. */
export async function loadHoldings(wallets: string[]): Promise<HoldingsData> {
  const perWallet = await Promise.all(wallets.map(walletBalances));
  const total = new Map<string, number>();
  for (const m of perWallet) for (const [mint, n] of m) total.set(mint, (total.get(mint) ?? 0) + n);
  const mints = [...total.keys()];
  // SOL first, so it's always priced.
  const toPrice = [WSOL, ...mints.filter((m) => m !== WSOL)].filter((m) => total.has(m)).slice(0, MAX_PRICED);
  const [usdPrices, symbols] = await Promise.all([tokenUsdNow(toPrice), tokenSymbols(toPrice)]);
  return {
    balances: mints.map((mint) => ({ mint, amount: total.get(mint)! })),
    usdPrices,
    pricedAt: new Date().toISOString(),
    unpricedCount: mints.filter((m) => !(m in usdPrices)).length,
    symbols: Object.fromEntries([...symbols].filter(([m]) => m in usdPrices)),
  };
}

/** Every swap from `historyYears` before the financial year up to its end (or now), plus USD/INR rates. */
export async function loadReportData(wallets: string[], fy: string, historyYears: number): Promise<ReportData> {
  const { start, end } = fyBounds(fy);
  const now = new Date();
  const to = end < now ? end : now;
  const from = new Date(start.getTime() - historyYears * 365 * DAY_MS);

  const raw = await Promise.all(wallets.map((w) => walletTrades(w, from, to)));
  const mints = raw.flat().flatMap((t) => [t.attributes.from_token_address, t.attributes.to_token_address]);
  const [symbols, rates] = await Promise.all([tokenSymbols(mints), usdInrRates(from, to)]);

  // Where the feed's legs look broken, read what really moved from the chain and normalize again.
  const firstPass = wallets.map((w, i) => toSwaps(w, raw[i], symbols));
  const checks = await Promise.all(wallets.map((w, i) => chainDeltas(w, suspectTxs(firstPass[i].swaps))));

  const swaps: Swap[] = [];
  const stats = { anomalous: 0, repriced: 0, duplicates: 0, unmatched: 0, onchain: 0 };
  let unchecked = 0;
  wallets.forEach((w, i) => {
    const r = checks[i].deltas.size ? toSwaps(w, raw[i], symbols, checks[i].deltas) : firstPass[i];
    swaps.push(...r.swaps);
    for (const k of Object.keys(stats) as (keyof typeof stats)[]) stats[k] += r.stats[k];
    unchecked += checks[i].failed;
  });

  const warnings: string[] = [];
  // "1 swap … It's" / "176 swaps … They're"
  const n = (count: number) => (count === 1 ? { swaps: "1 swap", were: "was", they: "It's", them: "it" } : { swaps: `${count} swaps`, were: "were", they: "They're", them: "them" });
  if (stats.onchain) {
    const w = n(stats.onchain);
    warnings.push(`${w.swaps} had a step missing from the price feed, so what was sold and bought was read from the Solana transaction itself. ${w.they} marked "checked on-chain".`);
  }
  if (unchecked) warnings.push(`${n(unchecked).swaps} looked incomplete in the price feed but couldn't be checked on Solana just now. Run the report again to retry.`);
  if (stats.repriced) {
    const w = n(stats.repriced);
    warnings.push(`${w.swaps} had prices on the two sides that disagreed by more than 3x; we valued ${w.them} by the SOL or stablecoin side. ${w.they} marked "price checked" in the table.`);
  }
  if (stats.anomalous) {
    const w = n(stats.anomalous);
    warnings.push(`${w.swaps} ${w.were} flagged by Coingecko as having unusual prices. ${w.they} marked "unusual price" in the table.`);
  }
  // A year still running isn't a warning: the answer's heading already says "up to <date>".

  return { fy, wallets, from: from.toISOString(), to: to.toISOString(), swaps, rates, warnings, generatedAt: now.toISOString() };
}

const LISTED: Record<string, string> = { [WSOL]: "solana", [USDC]: "usd-coin", [USDT]: "tether" };

export interface EstimateData {
  /** every incoming transfer of the requested tokens, priced in INR on its arrival day */
  lots: { mint: string; time: string; amount: number; inrPerToken: number; txHash: string }[];
  /** daily INR prices per token, for the safe fallback in tax.ts */
  series: Record<string, RateSeries>;
  /** earliest of the first swap and the first incoming transfer */
  firstActivity: string;
  /** tokens whose prices couldn't be loaded this time; they count as free until a retry */
  failedMints: number;
}

/** Runs `fn` over `items`, at most `limit` at a time. */
async function pool<T>(items: T[], limit: number, fn: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < items.length) await fn(items[next++]);
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

/** Market evidence for tokens sold without a known purchase. See Estimates in tax.ts. */
export async function loadEstimates(wallets: string[], mints: string[], from: Date, to: Date, first: Date): Promise<EstimateData> {
  const [transfers, usdInr] = await Promise.all([
    Promise.all(wallets.map((w) => walletTransfersIn(w, from, to))).then((all) => all.flat()),
    usdInrRates(from, to),
  ]);

  // One daily INR series per token: listed coins directly, onchain tokens from USD candles.
  // A few at a time: 40 at once trips the rate limit, and a token that silently fails counts as free.
  const series: Record<string, RateSeries> = {};
  let failedMints = 0;
  await pool(mints, 6, async (mint) => {
    try {
      const coinId = LISTED[mint];
      const s = coinId
        ? await coinInrSeries(coinId, from, to)
        : (await tokenUsdDaily(mint, from, to)).map(([t, usd]) => [t, usd * rateAt(usdInr, t)] as [number, number]);
      if (s.length) series[mint] = s;
    } catch (e) {
      failedMints++;
      console.warn(`price series failed for ${mint}:`, e instanceof Error ? e.message : e);
    }
  });

  const wanted = new Set(mints);
  const own = new Set(wallets);
  const lots: EstimateData["lots"] = [];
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

  return { lots, series, firstActivity: new Date(firstMs).toISOString(), failedMints };
}

/** The whole report in one go, estimates included: what the website shows by default. */
export async function buildReport(
  wallets: string[],
  fy: string,
  historyYears = 1,
): Promise<{ data: ReportData; report: TaxReport; estimated: boolean; failedMints: number }> {
  const data = await loadReportData(wallets, fy, historyYears);
  const input = estimateInputs(data.swaps, data.rates, data.fy);
  if (!input) return { data, report: computeReport(data.swaps, data.rates, data.fy), estimated: false, failedMints: 0 };
  const est = await loadEstimates(wallets, input.mints, new Date(data.from), new Date(data.to), new Date(input.first));
  const estimates: Estimates = { lots: withoutSwapTransfers(est.lots, data.swaps), series: est.series, firstActivity: est.firstActivity };
  return { data, report: computeReport(data.swaps, data.rates, data.fy, [], estimates), estimated: true, failedMints: est.failedMints };
}
