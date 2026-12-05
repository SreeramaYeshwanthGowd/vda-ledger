import "server-only";
import { env } from "./env";
import { SAMPLE_WALLETS } from "./samples";

// Usage numbers for /stats, kept in Upstash Redis over its REST API. Without the store every call
// is a no-op, so the app works the same. Sample wallets are never counted as users.
//
//   w:all, w:web, w:blink, w:telegram   sets of wallets checked (all channels / per channel)
//   day:YYYY-MM-DD                      set of wallets checked that day (IST)
//   runs:<channel>, runs:sample         report counts
//   tg:chats                            set of Telegram chats (hashed), i.e. bot users
//   shares                              recent shared results (JSON), newest first
//   proofs, proofs:sigs                 on-chain proofs (JSON) and their signatures, for de-duplication

const URL_ = env("KV_REST_API_URL") ?? env("UPSTASH_REDIS_REST_URL");
const TOKEN = env("KV_REST_API_TOKEN") ?? env("UPSTASH_REDIS_REST_TOKEN");

export const statsEnabled = () => !!(URL_ && TOKEN);

type Cmd = (string | number)[];

/** A store call that takes longer is given up (as if there were no store): counting must never hold a request (R1-8). */
const STORE_DEADLINE_MS = 3_000;

async function pipeline(cmds: Cmd[]): Promise<unknown[] | null> {
  if (!URL_ || !TOKEN || !cmds.length) return null;
  const stop = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const call = async (): Promise<unknown[] | null> => {
    const res = await fetch(`${URL_}/pipeline`, {
      method: "POST",
      headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" },
      body: JSON.stringify(cmds),
      cache: "no-store",
      signal: stop.signal,
    });
    if (!res.ok) return null;
    return ((await res.json()) as { result: unknown }[]).map((r) => r.result);
  };
  try {
    return await Promise.race([
      call(),
      new Promise<null>((r) => {
        timer = setTimeout(() => {
          stop.abort();
          r(null);
        }, STORE_DEADLINE_MS);
      }),
    ]);
  } catch {
    return null; // counting must never break the app
  } finally {
    clearTimeout(timer);
  }
}

const istDay = (d = new Date()) => new Date(d.getTime() + 5.5 * 3600_000).toISOString().slice(0, 10);

async function hash(s: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`vda-ledger-stats:${s}`));
  return [...new Uint8Array(buf)].slice(0, 12).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export type Channel = "web" | "blink" | "telegram";

export async function recordReport(channel: Channel, wallets: string[], telegramChat?: number): Promise<void> {
  const real = wallets.filter((w) => !SAMPLE_WALLETS.has(w));
  const cmds: Cmd[] = [["INCR", real.length ? `runs:${channel}` : "runs:sample"]];
  const day = `day:${istDay()}`;
  for (const w of real) cmds.push(["SADD", "w:all", w], ["SADD", `w:${channel}`, w], ["SADD", day, w]);
  if (telegramChat !== undefined) cmds.push(["SADD", "tg:chats", await hash(String(telegramChat))]);
  await pipeline(cmds);
}

export interface SharedItem {
  wallet: string;
  fy: string;
  taxInr: number;
  url: string;
  at: string;
}

export async function recordShare(item: Omit<SharedItem, "at">): Promise<void> {
  if (SAMPLE_WALLETS.has(item.wallet)) return;
  await pipeline([
    ["LPUSH", "shares", JSON.stringify({ ...item, at: new Date().toISOString() })],
    ["LTRIM", "shares", 0, 199],
  ]);
}

export interface ProofItem {
  signature: string;
  wallet: string;
  fy: string;
  /** unix seconds, from the chain */
  blockTime: number | null;
}

/** Stores a verified on-chain proof once. Returns false if it was already listed. */
export async function recordProof(p: ProofItem): Promise<boolean> {
  const added = await pipeline([["SADD", "proofs:sigs", p.signature]]);
  if (!added || added[0] !== 1) return false;
  await pipeline([["LPUSH", "proofs", JSON.stringify(p)]]);
  return true;
}

export interface Stats {
  enabled: boolean;
  wallets: number;
  byChannel: Record<Channel, number>;
  runs: Record<Channel | "sample", number>;
  telegramUsers: number;
  daily: { day: string; wallets: number }[];
  shares: SharedItem[];
  proofs: ProofItem[];
}

const DAYS = 14;

export async function readStats(): Promise<Stats> {
  const days = Array.from({ length: DAYS }, (_, i) => istDay(new Date(Date.now() - (DAYS - 1 - i) * 86_400_000)));
  const r = await pipeline([
    ["SCARD", "w:all"],
    ["SCARD", "w:web"],
    ["SCARD", "w:blink"],
    ["SCARD", "w:telegram"],
    ["MGET", "runs:web", "runs:blink", "runs:telegram", "runs:sample"],
    ["SCARD", "tg:chats"],
    ["LRANGE", "shares", 0, 49],
    ["LRANGE", "proofs", 0, 199],
    ...days.map((d) => ["SCARD", `day:${d}`]),
  ]);
  const n = (v: unknown) => Number(v ?? 0) || 0;
  const parse = <T,>(xs: unknown): T[] => ((xs as string[] | null) ?? []).flatMap((x) => {
    try {
      return [JSON.parse(x) as T];
    } catch {
      return [];
    }
  });
  if (!r) {
    return {
      enabled: statsEnabled(),
      wallets: 0,
      byChannel: { web: 0, blink: 0, telegram: 0 },
      runs: { web: 0, blink: 0, telegram: 0, sample: 0 },
      telegramUsers: 0,
      daily: days.map((day) => ({ day, wallets: 0 })),
      shares: [],
      proofs: [],
    };
  }
  const runs = (r[4] as unknown[]) ?? [];
  return {
    enabled: true,
    wallets: n(r[0]),
    byChannel: { web: n(r[1]), blink: n(r[2]), telegram: n(r[3]) },
    runs: { web: n(runs[0]), blink: n(runs[1]), telegram: n(runs[2]), sample: n(runs[3]) },
    telegramUsers: n(r[5]),
    shares: parse<SharedItem>(r[6]),
    proofs: parse<ProofItem>(r[7]),
    daily: days.map((day, i) => ({ day, wallets: n(r[8 + i]) })),
  };
}
