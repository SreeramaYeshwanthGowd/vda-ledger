import "server-only";
import { env, positiveInt } from "./env";

/**
 * A small per-IP limit so a public deployment can't burn the API key. It lives in memory, so on
 * serverless it applies per instance; set RATE_LIMIT_PER_HOUR to tune it.
 */
const LIMIT = positiveInt(env("RATE_LIMIT_PER_HOUR"), 30);
/**
 * With a wallet named (the blink routes), each wallet gets LIMIT an hour and one address up to this many times that:
 * a blink client may send every user's press from one shared address.
 */
const SHARED_ADDRESS_FACTOR = 10;
const hits = new Map<string, number[]>();

/** Counts one request for `key` in `bucket`; true once it's over the hourly limit. */
export function overLimit(key: string, bucket: string, limit = LIMIT): boolean {
  const k = `${bucket}:${key}`;
  const now = Date.now();
  const recent = (hits.get(k) ?? []).filter((t) => now - t < 3600_000);
  recent.push(now);
  hits.set(k, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > limit;
}

/** Over the limit for this network, or, when `account` is given, for that wallet (R1-14). */
export function rateLimited(req: Request, bucket: string, account?: string): boolean {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (!account) return overLimit(ip, bucket);
  const byAccount = overLimit(`acct:${account}`, bucket);
  const byAddress = overLimit(ip, bucket, LIMIT * SHARED_ADDRESS_FACTOR);
  return byAccount || byAddress;
}
