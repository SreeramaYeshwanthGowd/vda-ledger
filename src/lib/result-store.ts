import "server-only";
import { env } from "./env";
import { memoryStore, RESULT_TTL_MS, type CardSummary, type ResultStore } from "./blink";

// Where the blink keeps finished results (see press() in blink.ts). With Upstash set up, every server instance shares
// them, so "Check again" finds the result whichever instance answers it; without it, this instance's memory.

/** A store call that takes longer than this is given up (treated as empty), so it can't eat the blink's 15 s. */
const STORE_TIMEOUT_MS = 2_000;

export function upstashStore(url: string, token: string): ResultStore {
  const run = async (command: (string | number)[]): Promise<unknown> => {
    const res = await fetch(url, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify(command),
      cache: "no-store",
      signal: AbortSignal.timeout(STORE_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`store ${res.status}`);
    return ((await res.json()) as { result: unknown }).result;
  };
  return {
    async get(key) {
      try {
        const v = await run(["GET", `blink:${key}`]);
        return typeof v === "string" ? (JSON.parse(v) as CardSummary) : null;
      } catch {
        return null;
      }
    },
    async set(key, value) {
      await run(["SET", `blink:${key}`, JSON.stringify(value), "PX", RESULT_TTL_MS]);
    },
  };
}

const URL_ = env("KV_REST_API_URL") ?? env("UPSTASH_REDIS_REST_URL");
const TOKEN = env("KV_REST_API_TOKEN") ?? env("UPSTASH_REDIS_REST_TOKEN");

/** The store for this deployment: Upstash when configured, else memory. */
export const resultStore: ResultStore = URL_ && TOKEN ? upstashStore(URL_, TOKEN) : memoryStore();
