import "server-only";
import { coinInrSeries, pool, tokenInfo, tokenUsdDaily, tokenUsdDailyLows, tokenUsdHourly, tokenUsdNow, HOURLY_SPAN_HOURS, usdInrRates, walletTrades, walletTransfersIn, type WalletTransfer } from "./coingecko";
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
  /** token logos (Coingecko image_url) by mint, where Coingecko has one */
  images: Record<string, string>;
  generatedAt: string;
}

const MAX_PRICED = 150; // 5 price calls; memecoin wallets can hold hundreds of dust tokens

/**
 * What the wallets hold right now, with today's USD prices from Coingecko. See src/lib/holdings.ts. `first`: tokens to
 * price before the rest (those with purchases not yet sold, which "if you sold today" can match), after SOL.
 */
export async function loadHoldings(wallets: string[], first: string[] = []): Promise<HoldingsData> {
  const perWallet = await Promise.all(wallets.map(walletBalances));
  const total = new Map<string, number>();
  for (const m of perWallet) for (const [mint, n] of m) total.set(mint, (total.get(mint) ?? 0) + n);
  const mints = [...total.keys()];
  // SOL first, so it's always priced; then the tokens asked for first; then the rest, up to MAX_PRICED.
  const toPrice = [...new Set([WSOL, ...first, ...mints])].filter((m) => total.has(m)).slice(0, MAX_PRICED);
  // One /tokens/multi call per 30 gives the symbols and, at no extra cost, how much each token's pools hold.
  const [usdPrices, info] = await Promise.all([tokenUsdNow(toPrice), tokenInfo(toPrice)]);
  const priced = [...info].filter(([m]) => m in usdPrices);
  const looked = new Set(toPrice);
  return {
    balances: mints.map((mint) => ({ mint, amount: total.get(mint)! })),
    usdPrices,
    pricedAt: new Date().toISOString(),
    unpricedCount: toPrice.filter((m) => !(m in usdPrices)).length,
    overCapCount: mints.filter((m) => !looked.has(m)).length,
    symbols: Object.fromEntries(priced.map(([m, i]) => [m, i.symbol])),
    reserveUsd: Object.fromEntries(priced.filter(([, i]) => i.reserveUsd !== undefined).map(([m, i]) => [m, i.reserveUsd!])),
  };
}

const NO_SYMBOLS = new Map<string, string>();

/**
 * Every swap from `historyYears` before the financial year up to its end (or now, or `asOf` if earlier), plus USD/INR
 * rates. `asOf` freezes the report at a moment (a blink record's time), so it can be rebuilt after later swaps.
 * `onFirstPass` gets the swaps as soon as they're read, before the symbols and on-chain checks are in,
 * so a caller can start on what it needs next (see buildReport).
 */
export async function loadReportData(
  wallets: string[],
  fy: string,
  historyYears: number,
  onFirstPass?: (swaps: Swap[], span: { from: Date; to: Date }) => void,
  asOf?: Date,
): Promise<ReportData> {
  const { start, end } = fyBounds(fy);
  const now = new Date();
  const to = new Date(Math.min(end.getTime(), now.getTime(), asOf?.getTime() ?? Infinity));
  const from = new Date(start.getTime() - historyYears * 365 * DAY_MS);

  // The feed takes whole minutes, so a trade later in `to`'s minute is dropped here: up to `to`, exactly.
  const upTo = (t: { attributes: { block_timestamp: string } }) => Date.parse(t.attributes.block_timestamp) <= to.getTime();
  const raw = (await Promise.all(wallets.map((w) => walletTrades(w, from, to)))).map((ts) => ts.filter(upTo));
  const mints = raw.flat().flatMap((t) => [t.attributes.from_token_address, t.attributes.to_token_address]);

  // Where the feed's legs look broken, read what really moved from the chain and normalize again.
  // Symbols are only labels, so a first pass without them already shows which transactions to check,
  // and the symbol lookup and the chain reads can run side by side.
  const firstPass = wallets.map((w, i) => toSwaps(w, raw[i], NO_SYMBOLS));
  onFirstPass?.(firstPass.flatMap((p) => p.swaps), { from, to });
  const [info, rates, checks] = await Promise.all([
    tokenInfo(mints),
    usdInrRates(from, to),
    Promise.all(wallets.map((w, i) => chainDeltas(w, suspectTxs(firstPass[i].swaps)))),
  ]);
  const symbols = new Map([...info].map(([m, i]) => [m, i.symbol]));
  // Logos for the breakdown table, from the same call.
  const images = Object.fromEntries([...info].filter(([, i]) => i.imageUrl).map(([m, i]) => [m, i.imageUrl!]));

  const swaps: Swap[] = [];
  const stats = { anomalous: 0, repriced: 0, duplicates: 0, unmatched: 0, onchain: 0 };
  let unchecked = 0;
  wallets.forEach((w, i) => {
    const r = toSwaps(w, raw[i], symbols, checks[i].deltas);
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

  return { fy, wallets, from: from.toISOString(), to: to.toISOString(), swaps, rates, warnings, images, generatedAt: now.toISOString() };
}

const LISTED: Record<string, string> = { [WSOL]: "solana", [USDC]: "usd-coin", [USDT]: "tether" };

export interface EstimateData {
  /** every incoming transfer of the requested tokens, priced in INR in its arrival hour (`hourly`), else on its arrival day */
  lots: { mint: string; time: string; amount: number; inrPerToken: number; txHash: string; hourly?: boolean }[];
  /** daily INR prices per token, for the safe fallback in tax.ts */
  series: Record<string, RateSeries>;
  /** daily INR lows (candle lows) for onchain tokens: the fallback's cost when present (R1-13) */
  lows: Record<string, RateSeries>;
  /** earliest of the first swap and the first incoming transfer */
  firstActivity: string;
  /** tokens whose prices couldn't be loaded this time; they count as free until a retry */
  failedMints: number;
}

/** Every token sent into the wallets over the period (Coingecko lists SPL tokens, not native SOL). */
function transfersIn(wallets: string[], from: Date, to: Date): Promise<WalletTransfer[]> {
  const p = Promise.all(wallets.map((w) => walletTransfersIn(w, from, to))).then((all) => all.flat());
  p.catch(() => {}); // awaited by the caller; this only keeps a failure from counting as unhandled meanwhile
  return p;
}

/**
 * Market evidence for tokens sold without a known purchase. See Estimates in tax.ts.
 * `transfers` can be passed in when the caller already started reading them (see buildReport).
 */
export async function loadEstimates(
  wallets: string[],
  mints: string[],
  from: Date,
  to: Date,
  first: Date,
  transfers: Promise<WalletTransfer[]> = transfersIn(wallets, from, to),
): Promise<EstimateData> {
  const usdInr = await usdInrRates(from, to);

  // One daily INR series per token: listed coins directly, onchain tokens from USD candles. Read while
  // the transfers load (neither needs the other), a few at a time: 40 at once trips the rate limit,
  // and a token that silently fails counts as at ₹0 cost.
  const series: Record<string, RateSeries> = {};
  const lows: Record<string, RateSeries> = {};
  let failedMints = 0;
  const inr = (usd: RateSeries) => usd.map(([t, p]) => [t, p * rateAt(usdInr, t)] as [number, number]);
  const [arrivals] = await Promise.all([
    transfers,
    pool(mints, 6, async (mint) => {
      try {
        const coinId = LISTED[mint];
        const s = coinId ? await coinInrSeries(coinId, from, to) : inr(await dailySeries(mint, from, to));
        if (s.length) series[mint] = s;
        // The same candles' lows (same request, cached): what the fallback cost uses (R1-13).
        const l = coinId ? [] : inr(await tokenUsdDailyLows(mint, from, to));
        if (l.length) lows[mint] = l;
      } catch (e) {
        failedMints++;
        console.warn(`price series failed for ${mint}:`, e instanceof Error ? e.message : e);
      }
    }),
  ]);

  const wanted = new Set(mints);
  const own = new Set(wallets);
  const lots: EstimateData["lots"] = [];
  let firstMs = first.getTime();
  for (const t of arrivals) {
    const a = t.attributes;
    const ms = Date.parse(a.block_timestamp);
    if (ms > to.getTime()) continue; // later in the last minute than the report goes (see loadReportData)
    firstMs = Math.min(firstMs, ms);
    const amount = Number(a.amount ?? 0);
    const s = series[a.token_address];
    if (!wanted.has(a.token_address) || !(amount > 0) || !s) continue;
    // Moving tokens between your own wallets isn't a purchase: their cost is already in the history.
    if (a.from_address && own.has(a.from_address)) continue;
    lots.push({ mint: a.token_address, time: a.block_timestamp, amount, inrPerToken: rateAt(s, ms), txHash: a.tx_hash });
  }
  await priceAtArrivalHour(lots, mints, usdInr);

  return { lots, series, lows, firstActivity: new Date(firstMs).toISOString(), failedMints };
}

/** Most ohlcv/hour calls one report makes for arrival hours; arrivals past them keep the day's close (R1-13). */
export const HOURLY_CALLS_MAX = 12;
const HOUR_MS = 3_600_000;

/**
 * Reprices transfers in from the hourly candle of the hour each arrived in, instead of the day's close (R1-13). One call
 * covers 1,000 hours of a token's arrivals, latest first; tokens in `mints` order (biggest sale first); at most
 * HOURLY_CALLS_MAX calls per report. An arrival whose hour has no candle (nothing traded), a listed coin, a failed call
 * or one past the bound keeps the day's close.
 */
async function priceAtArrivalHour(lots: EstimateData["lots"], mints: string[], usdInr: RateSeries): Promise<void> {
  const windows: { mint: string; before: number; lots: EstimateData["lots"] }[] = [];
  for (const mint of mints) {
    if (LISTED[mint]) continue;
    const mine = lots.filter((l) => l.mint === mint).sort((a, b) => Date.parse(b.time) - Date.parse(a.time));
    for (const lot of mine) {
      const ms = Date.parse(lot.time);
      const w = windows.find((x) => x.mint === mint && ms >= x.before - (HOURLY_SPAN_HOURS - 1) * HOUR_MS);
      if (w) w.lots.push(lot);
      else if (windows.length < HOURLY_CALLS_MAX) windows.push({ mint, before: Math.ceil(ms / HOUR_MS) * HOUR_MS, lots: [lot] });
    }
  }
  await pool(windows, 6, async (w) => {
    let hourly: RateSeries;
    try {
      hourly = await tokenUsdHourly(w.mint, new Date(w.before));
    } catch (e) {
      console.warn(`hourly prices failed for ${w.mint}:`, e instanceof Error ? e.message : e);
      return;
    }
    const byHour = new Map(hourly.map(([t, p]) => [Math.floor(t / HOUR_MS), p]));
    for (const lot of w.lots) {
      const ms = Date.parse(lot.time);
      const usd = byHour.get(Math.floor(ms / HOUR_MS));
      if (!usd) continue;
      lot.inrPerToken = usd * rateAt(usdInr, ms);
      lot.hourly = true;
    }
  });
}

/** The raw daily series an estimate needs for a token: INR for listed coins, USD candles for the rest. */
function dailySeries(mint: string, from: Date, to: Date): Promise<RateSeries> {
  const coinId = LISTED[mint];
  return coinId ? coinInrSeries(coinId, from, to) : tokenUsdDaily(mint, from, to);
}

/**
 * Starts reading the daily prices that estimates will need, while the rest of the report loads. loadEstimates asks for
 * the same requests later and joins these (the Coingecko client sends each request once and caches it).
 */
function prefetchSeries(mints: string[], from: Date, to: Date): void {
  void pool(mints, 6, (mint) => dailySeries(mint, from, to).then(() => undefined, () => undefined));
}

/** A stand-in USD/INR rate: enough to see which tokens lack a purchase, which doesn't depend on rupee values. */
const ONE_TO_ONE: RateSeries = [[0, 1]];

/** The whole report in one go, estimates included: what the website shows by default. `asOf`: see loadReportData. */
export async function buildReport(
  wallets: string[],
  fy: string,
  historyYears = 1,
  asOf?: Date,
): Promise<{ data: ReportData; report: TaxReport; estimated: boolean; failedMints: number }> {
  // Transfers in don't depend on the swaps. Once the first pass shows that some tokens were sold with
  // no purchase in the history (so estimates will be needed), start reading them while the on-chain
  // checks finish, instead of after: about five seconds less on a busy wallet.
  const early: { transfers?: Promise<WalletTransfer[]>; firstPassMs?: number } = {};
  const t0 = Date.now();
  const data = await loadReportData(wallets, fy, historyYears, (swaps, span) => {
    early.firstPassMs = Date.now() - t0;
    const needed = estimateInputs(swaps, ONE_TO_ONE, fy);
    if (needed) {
      early.transfers = transfersIn(wallets, span.from, span.to);
      prefetchSeries(needed.mints, span.from, span.to);
    }
  }, asOf);
  const t1 = Date.now();
  // One line per report in the server log, to see where a slow first look spends its time.
  const timing = (extra = "") =>
    console.info(`report ${fy} ${wallets.length} wallet(s), ${data.swaps.length} swaps: trades ${early.firstPassMs ?? "?"} ms, symbols/rates/chain ${t1 - t0 - (early.firstPassMs ?? 0)} ms${extra}`);
  const input = estimateInputs(data.swaps, data.rates, data.fy);
  if (!input) {
    timing();
    return { data, report: computeReport(data.swaps, data.rates, data.fy), estimated: false, failedMints: 0 };
  }
  const est = await loadEstimates(wallets, input.mints, new Date(data.from), new Date(data.to), new Date(input.first), early.transfers);
  timing(`, estimates for ${input.mints.length} tokens ${Date.now() - t1} ms`);
  const estimates: Estimates = { lots: withoutSwapTransfers(est.lots, data.swaps), series: est.series, lows: est.lows, firstActivity: est.firstActivity };
  return { data, report: computeReport(data.swaps, data.rates, data.fy, [], estimates), estimated: true, failedMints: est.failedMints };
}
