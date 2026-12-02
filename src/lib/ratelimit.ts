import "server-only";

/**
 * A small per-IP limit so a public deployment can't burn the API key. It lives in memory, so on
 * serverless it applies per instance; set RATE_LIMIT_PER_HOUR to tune it.
 */
const LIMIT = Number(process.env.RATE_LIMIT_PER_HOUR ?? 30);
const hits = new Map<string, number[]>();

export function rateLimited(req: Request, bucket: string): boolean {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const key = `${bucket}:${ip}`;
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < 3600_000);
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > LIMIT;
}
