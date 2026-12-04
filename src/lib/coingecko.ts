import "server-only";
import { env } from "./env";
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

// Small in-memory cache so repeat views of the same wallet do not spend API calls.
const cache = new Map<string, { at: number; ttl: number; value: unknown }>();

/** One call gives up after this and is retried, so a hung connection can't hold a whole report. Normal calls take 1-3 s. */
const CALL_TIMEOUT_MS = 15_000;

async function cg<T>(path: string, ttlMs: number): Promise<T> {
  const key = process.env.COINGECKO_API_KEY;
  if (!key) throw new CoingeckoError(MISSING_KEY, 500);
  const hit = cache.get(path);
  if (hit && Date.now() - hit.at < hit.ttl) return hit.value as T;

  for (let attempt = 0; ; attempt++) {
    const backoff = () => new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
    let res: Response;
    try {
      res = await fetch(BASE + path, {
        headers: { "x-cg-pro-api-key": key, accept: "application/json" },
        cache: "no-store",
        signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
      });
    } catch (e) {
      if (attempt < 3) {
        await backoff();
        continue;
      }
      throw e;
    }
    // Rate limits and server hiccups pass; retry them rather than lose the data.
    if ((res.status === 429 || res.status >= 500) && attempt < 3) {
      await backoff();
      continue;
    }
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new CoingeckoError(`Coingecko ${res.status} on ${path.split("?")[0]}: ${body.slice(0, 200)}`, res.status);
    }
    const value = (await res.json()) as T;
    if (cache.size > 500) cache.clear();
    cache.set(path, { at: Date.now(), ttl: ttlMs, value });
    return value;
  }
}

interface Page<T> {
  data: T[];
  meta?: { next_cursor: string | null };
}

const minute = (ms: number) => new Date(ms).toISOString().slice(0, 16); // YYYY-MM-DDTHH:MM

const PARALLEL_WINDOWS = 8; // well inside the 500 requests/minute limit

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
  await pool([...windows.keys()], PARALLEL_WINDOWS, async (i) => {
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

/** Daily price of a listed coin in INR (e.g. "solana", "usd-coin", "tether"). */
export async function coinInrSeries(coinId: string, from: Date, to: Date): Promise<RateSeries> {
  const q = new URLSearchParams({
    vs_currency: "inr",
    from: String(Math.floor(from.getTime() / 1000) - 3 * 86_400),
    to: String(Math.floor(to.getTime() / 1000)),
    interval: "daily",
  });
  const res = await cg<{ prices: [number, number][] }>(`/coins/${coinId}/market_chart/range?${q}`, 6 * 3600 * 1000);
  return res.prices.filter(([, p]) => p > 0).sort((a, b) => a[0] - b[0]);
}

/**
 * Daily USD closes of a Solana token between two dates (up to 1,000 days), from its onchain candles.
 * Empty if the token has no market; throws if the lookup itself failed, so the caller can say so.
 */
export async function tokenUsdDaily(mint: string, from: Date, to: Date): Promise<RateSeries> {
  const days = Math.min(1000, Math.ceil((to.getTime() - from.getTime()) / DAY_MS) + 2);
  const before = Math.floor(to.getTime() / 1000) + 86_400;
  try {
    const res = await cg<{ data: { attributes: { ohlcv_list: [number, number, number, number, number, number][] } } }>(
      `/onchain/networks/solana/tokens/${mint}/ohlcv/day?before_timestamp=${before}&limit=${days}&currency=usd`,
      6 * 3600 * 1000,
    );
    return (res.data?.attributes?.ohlcv_list ?? [])
      .map(([ts, , , , close]) => [ts * 1000, close] as [number, number])
      .filter(([, p]) => p > 0)
      .sort((a, b) => a[0] - b[0]);
  } catch (e) {
    if (e instanceof CoingeckoError && e.status === 404) return [];
    throw e;
  }
}

/** USD price of a Solana token on a day, from its onchain daily candles (close). Null if it had no market. */
export async function tokenUsdOn(mint: string, day: Date): Promise<number | null> {
  const before = Math.floor(day.getTime() / 1000) + 86_400;
  try {
    const res = await cg<{ data: { attributes: { ohlcv_list: [number, number, number, number, number, number][] } } }>(
      `/onchain/networks/solana/tokens/${mint}/ohlcv/day?before_timestamp=${before}&limit=1&currency=usd`,
      DAY_MS,
    );
    const close = res.data?.attributes?.ohlcv_list?.[0]?.[4];
    return close && close > 0 ? close : null;
  } catch {
    return null;
  }
}

/** Token symbols for Solana mints, 30 per request, several requests at a time (a busy wallet has hundreds of tokens). */
export async function tokenSymbols(mints: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const unique = [...new Set(mints)];
  const batches: string[][] = [];
  for (let i = 0; i < unique.length; i += 30) batches.push(unique.slice(i, i + 30));
  await pool(batches, PARALLEL_WINDOWS, async (batch) => {
    try {
      const res = await cg<Page<{ attributes: { address: string; symbol: string } }>>(
        `/onchain/networks/solana/tokens/multi/${batch.join(",")}`,
        7 * DAY_MS,
      );
      for (const t of res.data) out.set(t.attributes.address, t.attributes.symbol);
    } catch {
      // Symbols are cosmetic; fall back to shortened addresses.
    }
  });
  return out;
}

/** Current USD prices for Solana tokens, 30 per request, cached for a minute. Tokens with no price are left out. */
export async function tokenUsdNow(mints: string[]): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  const unique = [...new Set(mints)];
  const batches: string[][] = [];
  for (let i = 0; i < unique.length; i += 30) batches.push(unique.slice(i, i + 30));
  await Promise.all(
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
  return out;
}

/** USD to INR over a period, using Coingecko's USDC price in rupees. */
export function usdInrRates(from: Date, to: Date): Promise<RateSeries> {
  return coinInrSeries("usd-coin", from, to);
}
