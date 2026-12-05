import "server-only";
import { env } from "./env";
import { fixtureResponse, fixturesOn } from "./fixtures";
import type { RateSeries } from "./tax";
import type { WalletTrade } from "./normalize";

// Coingecko client. Server only, so the key stays off the client.

const BASE = env("COINGECKO_API_BASE") ?? "https://pro-api.coingecko.com/api/v3";
const WINDOW_DAYS = 30; // the wallet trades endpoint allows at most 30 days per request
const DAY_MS = 86_400_000;

export class CoingeckoError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export const MISSING_KEY = "COINGECKO_API_KEY is not set. Copy .env.example to .env.local and add your key.";

/** What to tell the person when reading a wallet fails. The details stay in the server log. */
export function failureMessage(e: unknown): string {
  if (!(e instanceof CoingeckoError)) return "Something went wrong reading this wallet. Try again in a minute.";
  if (e.message === MISSING_KEY) return MISSING_KEY;
  if (e.status === 429) return "The price service (Coingecko) is busy right now. Try again in a minute.";
  if (e.status === 401 || e.status === 403)
    return "The price service turned down this app's API key. Running VDA Ledger yourself? Check COINGECKO_API_KEY in .env.local: wallet data needs the Analyst plan or above.";
  return "The price service (Coingecko) had a problem with this wallet just now. Try again in a minute.";
}

/** A small in-memory cache with a time limit per entry; when full, the oldest entry makes room. */
export class BoundedCache<V> {
  private items = new Map<string, { until: number; value: V }>();
  constructor(private readonly max: number) {}
  get size() {
    return this.items.size;
  }
  get(key: string): V | undefined {
    const hit = this.items.get(key);
    if (!hit) return undefined;
    if (Date.now() >= hit.until) {
      this.items.delete(key);
      return undefined;
    }
    return hit.value;
  }
  set(key: string, value: V, ttlMs: number) {
    this.items.delete(key);
    if (this.items.size >= this.max) this.items.delete(this.items.keys().next().value!);
    this.items.set(key, { until: Date.now() + ttlMs, value });
  }
}

// Repeat views of the same wallet don't spend API calls, and the same request made twice at once is sent once.
const cache = new BoundedCache<unknown>(500);
const inFlight = new Map<string, Promise<unknown>>();

/** One attempt gives up after this and is retried, so a hung connection can't hold a whole report. Normal calls take 1-3 s. */
const CALL_TIMEOUT_MS = 15_000;
/** All attempts of one call, waits included, end by this: well inside Vercel's 60 s limit for the whole report. */
export const CALL_DEADLINE_MS = 45_000;

function cg<T>(path: string, ttlMs: number): Promise<T> {
  // VDA_FIXTURES=1: hand-made responses for the synthetic wallet, no key and no network (see fixtures.ts).
  if (fixturesOn()) {
    try {
      return Promise.resolve(fixtureResponse(path) as T);
    } catch (e) {
      return Promise.reject(new CoingeckoError(e instanceof Error ? e.message : "No fixture", 404));
    }
  }
  const key = process.env.COINGECKO_API_KEY;
  if (!key) return Promise.reject(new CoingeckoError(MISSING_KEY, 500));
  const hit = cache.get(path);
  if (hit !== undefined) return Promise.resolve(hit as T);
  const running = inFlight.get(path);
  if (running) return running as Promise<T>;
  const run = fetchWithRetry<T>(path, key)
    .then((value) => {
      cache.set(path, value, ttlMs);
      return value;
    })
    .finally(() => inFlight.delete(path));
  inFlight.set(path, run);
  return run;
}

async function fetchWithRetry<T>(path: string, key: string): Promise<T> {
  const deadline = Date.now() + CALL_DEADLINE_MS;
  const timedOut = () => new CoingeckoError(`Coingecko took too long on ${path.split("?")[0]}`, 504);
  for (let attempt = 0; ; attempt++) {
    const left = () => deadline - Date.now();
    // Wait before the next attempt, if there's time for one; false if there isn't.
    const backoff = async () => {
      const wait = 1000 * 2 ** attempt;
      if (attempt >= 3 || left() <= wait) return false;
      await new Promise((r) => setTimeout(r, wait));
      return true;
    };
    if (left() <= 0) throw timedOut();
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), Math.min(CALL_TIMEOUT_MS, left()));
    let res: Response;
    try {
      res = await fetch(BASE + path, {
        headers: { "x-cg-pro-api-key": key, accept: "application/json" },
        cache: "no-store",
        signal: ctrl.signal,
      });
    } catch (e) {
      if (await backoff()) continue;
      throw left() <= 0 || ctrl.signal.aborted ? timedOut() : e;
    } finally {
      clearTimeout(timer);
    }
    // Rate limits and server hiccups pass; retry them rather than lose the data.
    if (res.status === 429 || res.status >= 500) {
      console.warn(`coingecko ${res.status} on ${path.split("/").slice(0, 4).join("/")}, attempt ${attempt + 1}`);
      if (await backoff()) continue;
    }
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new CoingeckoError(`Coingecko ${res.status} on ${path.split("?")[0]}: ${body.slice(0, 200)}`, res.status);
    }
    return (await res.json()) as T;
  }
}

interface Page<T> {
  data: T[];
  meta?: { next_cursor: string | null };
}

const minute = (ms: number) => new Date(ms).toISOString().slice(0, 16); // YYYY-MM-DDTHH:MM

const PARALLEL_WINDOWS = 8; // well inside the 500 requests/minute limit
/** 30-day windows of one wallet read at once: a year's history plus the year so far is about 20, so all of them. */
const PARALLEL_WALLET_WINDOWS = 16;

/** Runs `fn` over `items`, at most `limit` at a time. */
export async function pool<T>(items: T[], limit: number, fn: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < items.length) await fn(items[next++]);
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

/**
 * Walk a wallet endpoint that allows at most 30 days per request: windows fetched in
 * parallel, cursor pages within each window in order.
 */
async function walletWindows<T>(path: string, extra: Record<string, string>, from: Date, to: Date): Promise<T[]> {
  const now = Date.now();
  const windows: [number, number][] = [];
  for (let s = from.getTime(); s <= to.getTime(); s += WINDOW_DAYS * DAY_MS) {
    windows.push([s, Math.min(s + WINDOW_DAYS * DAY_MS - 60_000, to.getTime())]);
  }

  async function fetchWindow([s, e]: [number, number]): Promise<T[]> {
    // Closed windows never change, so they can be cached for a day; the current one for a minute.
    const ttl = e < now - DAY_MS ? DAY_MS : 60_000;
    const rows: T[] = [];
    let cursor: string | null = null;
    do {
      const q = new URLSearchParams({ from: minute(s), to: minute(e), per_page: "300", ...extra });
      if (cursor) q.set("cursor", cursor);
      const page: Page<T> = await cg(`${path}?${q}`, ttl);
      rows.push(...page.data);
      cursor = page.meta?.next_cursor ?? null;
    } while (cursor);
    return rows;
  }

  const results: T[][] = new Array(windows.length);
  await pool([...windows.keys()], PARALLEL_WALLET_WINDOWS, async (i) => {
    results[i] = await fetchWindow(windows[i]);
  });
  return results.flat();
}

/** All trades for a wallet between two dates. */
export function walletTrades(address: string, from: Date, to: Date): Promise<WalletTrade[]> {
  return walletWindows<WalletTrade>(`/onchain/networks/solana/wallets/${address}/trades`, { include_anomalous: "true" }, from, to);
}

export interface WalletTransfer {
  attributes: { tx_hash: string; token_address: string; amount: string | null; block_timestamp: string; direction: "in" | "out"; from_address?: string | null };
}

/** Tokens sent into a wallet (SPL tokens only; Coingecko does not list native SOL transfers yet). */
export function walletTransfersIn(address: string, from: Date, to: Date): Promise<WalletTransfer[]> {
  return walletWindows<WalletTransfer>(`/onchain/networks/solana/wallets/${address}/transfers`, { direction: "in" }, from, to);
}

/**
 * The end of a range, in unix seconds, moved on to the next whole hour: a range that ends "now" is then the same request
 * (and the same cache entry) for the rest of the hour, instead of a new one every second. Daily data is unchanged by it.
 */
const hourCeil = (d: Date) => Math.ceil(d.getTime() / 3_600_000) * 3600;

/** Daily price of a listed coin in INR (e.g. "solana", "usd-coin", "tether"). */
export async function coinInrSeries(coinId: string, from: Date, to: Date): Promise<RateSeries> {
  const q = new URLSearchParams({
    vs_currency: "inr",
    from: String(Math.floor(from.getTime() / 1000) - 3 * 86_400),
    to: String(hourCeil(to)),
    interval: "daily",
  });
  const res = await cg<{ prices: [number, number][] }>(`/coins/${coinId}/market_chart/range?${q}`, 6 * 3600 * 1000);
  return res.prices.filter(([, p]) => p > 0).sort((a, b) => a[0] - b[0]);
}

/**
 * Daily USD closes of a Solana token between two dates (up to 1,000 days), from its onchain candles.
 * Empty if the token has no market; throws if the lookup itself failed, so the caller can say so.
 */
export function tokenUsdDaily(mint: string, from: Date, to: Date): Promise<RateSeries> {
  return dailyCandles(mint, from, to, 4);
}

/**
 * Daily USD lows of a Solana token (each candle's l), from the same request as tokenUsdDaily (cached, so no extra call):
 * the lowest price each day, what a cautious estimate with nothing else to go on uses (R1-13).
 */
export function tokenUsdDailyLows(mint: string, from: Date, to: Date): Promise<RateSeries> {
  return dailyCandles(mint, from, to, 3);
}

/** Hours one ohlcv/hour call covers (its limit is 1,000 candles). */
export const HOURLY_SPAN_HOURS = 1000;

/**
 * Hourly USD closes of a Solana token for the 1,000 hours up to `before` (one call): to price a transfer in at the hour
 * it arrived (R1-13). Empty if the token has no market; throws if the lookup itself failed.
 */
export async function tokenUsdHourly(mint: string, before: Date): Promise<RateSeries> {
  try {
    const res = await cg<{ data: { attributes: { ohlcv_list: [number, number, number, number, number, number][] } } }>(
      `/onchain/networks/solana/tokens/${mint}/ohlcv/hour?before_timestamp=${hourCeil(before)}&limit=${HOURLY_SPAN_HOURS}&currency=usd`,
      6 * 3600 * 1000,
    );
    return (res.data?.attributes?.ohlcv_list ?? [])
      .map((c) => [c[0] * 1000, c[4]] as [number, number])
      .filter(([, p]) => p > 0)
      .sort((a, b) => a[0] - b[0]);
  } catch (e) {
    if (e instanceof CoingeckoError && e.status === 404) return [];
    throw e;
  }
}

/** One field of the daily candles [ts, o, h, l, c, v]: 4 for the close, 3 for the low. */
async function dailyCandles(mint: string, from: Date, to: Date, field: 3 | 4): Promise<RateSeries> {
  const before = hourCeil(to) + 86_400;
  const days = Math.min(1000, Math.ceil((before * 1000 - from.getTime()) / DAY_MS) + 1);
  try {
    const res = await cg<{ data: { attributes: { ohlcv_list: [number, number, number, number, number, number][] } } }>(
      `/onchain/networks/solana/tokens/${mint}/ohlcv/day?before_timestamp=${before}&limit=${days}&currency=usd`,
      6 * 3600 * 1000,
    );
    return (res.data?.attributes?.ohlcv_list ?? [])
      .map((c) => [c[0] * 1000, c[field]] as [number, number])
      .filter(([, p]) => p > 0)
      .sort((a, b) => a[0] - b[0]);
  } catch (e) {
    if (e instanceof CoingeckoError && e.status === 404) return [];
    throw e;
  }
}

/** What one /tokens/multi call says about a token: its symbol, its logo, and the USD held in all its pools. */
export interface TokenInfo {
  symbol: string;
  imageUrl?: string;
  /** total_reserve_in_usd: what the token's pools hold, both sides; how much selling it can absorb */
  reserveUsd?: number;
}

/** Symbol, logo and pool reserves for Solana mints, 30 per request, several requests at a time (a busy wallet has hundreds of tokens). */
export async function tokenInfo(mints: string[]): Promise<Map<string, TokenInfo>> {
  const out = new Map<string, TokenInfo>();
  const unique = [...new Set(mints)];
  const batches: string[][] = [];
  for (let i = 0; i < unique.length; i += 30) batches.push(unique.slice(i, i + 30));
  await pool(batches, PARALLEL_WINDOWS, async (batch) => {
    try {
      const res = await cg<Page<{ attributes: { address: string; symbol: string; image_url?: string | null; total_reserve_in_usd?: string | null } }>>(
        `/onchain/networks/solana/tokens/multi/${batch.join(",")}`,
        6 * 3600 * 1000,
      );
      for (const { attributes: a } of res.data) {
        const info: TokenInfo = { symbol: a.symbol };
        if (a.image_url && /^https:\/\//.test(a.image_url)) info.imageUrl = a.image_url; // "missing.png" means no logo
        const reserve = Number(a.total_reserve_in_usd);
        if (a.total_reserve_in_usd != null && Number.isFinite(reserve) && reserve >= 0) info.reserveUsd = reserve;
        out.set(a.address, info);
      }
    } catch {
      // Cosmetic and advisory; fall back to shortened addresses and no logo.
    }
  });
  return out;
}

/** Token symbols for Solana mints (see tokenInfo). */
export async function tokenSymbols(mints: string[]): Promise<Map<string, string>> {
  return new Map([...(await tokenInfo(mints))].map(([m, i]) => [m, i.symbol]));
}

/**
 * Current USD prices for Solana tokens, 30 per request, cached for a minute. Tokens with no price are left out, and so
 * are those of a request that failed (they show as unpriced); only if every request fails is it an error.
 */
export async function tokenUsdNow(mints: string[]): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  const unique = [...new Set(mints)];
  const batches: string[][] = [];
  for (let i = 0; i < unique.length; i += 30) batches.push(unique.slice(i, i + 30));
  const results = await Promise.allSettled(
    batches.map(async (batch) => {
      const res = await cg<{ data: { attributes: { token_prices: Record<string, string | null> } } }>(
        `/onchain/simple/networks/solana/token_price/${batch.join(",")}`,
        60_000,
      );
      for (const [mint, price] of Object.entries(res.data?.attributes?.token_prices ?? {})) {
        const p = Number(price);
        if (p > 0) out[batch.find((m) => m.toLowerCase() === mint.toLowerCase()) ?? mint] = p;
      }
    }),
  );
  const failed = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
  if (batches.length && failed.length === batches.length) throw failed[0].reason;
  return out;
}

/** USD to INR over a period, using Coingecko's USDC price in rupees. */
export function usdInrRates(from: Date, to: Date): Promise<RateSeries> {
  return coinInrSeries("usd-coin", from, to);
}
