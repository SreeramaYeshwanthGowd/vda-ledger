import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { NextRequest } from "next/server";
import bs58 from "bs58";

// Golden fixtures for the usage numbers on /stats (Upstash Redis over REST, one /pipeline call per write or read),
// written from the key layout in stats.ts's header: sample wallets never count as users, days are Indian days, a
// Telegram chat is stored only as a hash, a proof is listed once, and nothing breaks when the store is missing.

vi.mock("server-only", () => ({}));
const anchorTx = vi.fn();
vi.mock("@/lib/solana-rpc", async (orig) => ({ ...(await orig<typeof import("@/lib/solana-rpc")>()), anchorTx: (s: string) => anchorTx(s) }));

const REAL = "8PRDLHrvtzRvnschf85BoiG9etWqw2Wact5DjBHTXavV";
const BUSY = "H4osqQzpS9NMywUemGAdytntePEtP1ZvSrsSoW1bVRRC"; // a sample wallet
let sent: unknown[][][] = [];
let answer: (cmds: unknown[][]) => unknown[] = (cmds) => cmds.map(() => 1);

async function load(withStore: boolean) {
  vi.resetModules();
  vi.unstubAllEnvs();
  if (withStore) {
    vi.stubEnv("KV_REST_API_URL", "https://kv.example");
    vi.stubEnv("KV_REST_API_TOKEN", "t");
  } else {
    for (const k of ["KV_REST_API_URL", "KV_REST_API_TOKEN", "UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN"]) vi.stubEnv(k, "");
  }
  return import("../stats");
}

beforeEach(() => {
  sent = [];
  answer = (cmds) => cmds.map(() => 1);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      expect(url).toBe("https://kv.example/pipeline");
      const cmds = JSON.parse(String(init.body)) as unknown[][];
      sent.push(cmds);
      return new Response(JSON.stringify(answer(cmds).map((result) => ({ result }))));
    }),
  );
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-05T20:00:00Z")); // 6 Dec, 01:30 in India
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("golden: counting", () => {
  it("a real wallet counts once per channel and per Indian day; a sample wallet only as a sample run", async () => {
    const stats = await load(true);
    await stats.recordReport("web", [REAL, BUSY]);
    await stats.recordReport("blink", [BUSY]);
    expect(sent).toEqual([
      [
        ["INCR", "runs:web"],
        ["SADD", "w:all", REAL],
        ["SADD", "w:web", REAL],
        ["SADD", "day:2026-12-06", REAL],
      ],
      [["INCR", "runs:sample"]],
    ]);
  });

  it("a Telegram user is stored as 24 hex characters of SHA-256('vda-ledger-stats:<id>'), never the id", async () => {
    const stats = await load(true);
    await stats.recordReport("telegram", [REAL], 42);
    const hash = createHash("sha256").update("vda-ledger-stats:42").digest("hex").slice(0, 24);
    expect(sent[0].at(-1)).toEqual(["SADD", "tg:chats", hash]);
    expect(JSON.stringify(sent)).not.toContain('"42"');
  });

  it("shares: newest first, the last 200 kept, never a sample wallet's", async () => {
    const stats = await load(true);
    await stats.recordShare({ wallet: BUSY, fy: "2026-27", taxInr: 1, url: "u" });
    await stats.recordShare({ wallet: REAL, fy: "2026-27", taxInr: 6240, url: "u" });
    expect(sent).toEqual([
      [
        ["LPUSH", "shares", JSON.stringify({ wallet: REAL, fy: "2026-27", taxInr: 6240, url: "u", at: "2026-12-05T20:00:00.000Z" })],
        ["LTRIM", "shares", 0, 199],
      ],
    ]);
  });

  it("a proof is listed once", async () => {
    const stats = await load(true);
    const p = { signature: "S", wallet: REAL, fy: "2026-27", blockTime: 1 };
    expect(await stats.recordProof(p)).toBe(true);
    answer = () => [0];
    expect(await stats.recordProof(p)).toBe(false);
    expect(sent).toEqual([[["SADD", "proofs:sigs", "S"]], [["LPUSH", "proofs", JSON.stringify(p)]], [["SADD", "proofs:sigs", "S"]]]);
  });

  it("without a store: nothing is sent, and the page shows zeros for the last 14 Indian days", async () => {
    const stats = await load(false);
    await stats.recordReport("web", [REAL]);
    const s = await stats.readStats();
    expect(sent).toEqual([]);
    expect(s).toMatchObject({ enabled: false, wallets: 0, shares: [], proofs: [] });
    expect(s.daily).toHaveLength(14);
    expect(s.daily[0]).toEqual({ day: "2026-11-23", wallets: 0 });
    expect(s.daily[13]).toEqual({ day: "2026-12-06", wallets: 0 });
  });

  it("reads the numbers back, skipping a stored item that isn't JSON", async () => {
    const stats = await load(true);
    const share = { wallet: REAL, fy: "2026-27", taxInr: 6240, url: "u", at: "x" };
    answer = (cmds) => [12, 9, 2, 3, ["5", null, "1", "40"], 4, [JSON.stringify(share), "{oops"], [], ...cmds.slice(8).map((_, i) => (i === 13 ? 2 : 0))];
    const s = await stats.readStats();
    expect(s).toMatchObject({ enabled: true, wallets: 12, byChannel: { web: 9, blink: 2, telegram: 3 }, runs: { web: 5, blink: 0, telegram: 1, sample: 40 }, telegramUsers: 4, shares: [share], proofs: [] });
    expect(s.daily.at(-1)).toEqual({ day: "2026-12-06", wallets: 2 });
  });
});

describe("golden: POST /api/stats/proof", () => {
  const SIG = bs58.encode(new Uint8Array(64).fill(3));
  const post = async (body: unknown) => {
    const route = await import("@/app/api/stats/proof/route");
    return route.POST(new NextRequest("http://localhost/api/stats/proof", { method: "POST", headers: { "x-forwarded-for": `203.0.113.${Math.floor(Math.random() * 250)}` }, body: JSON.stringify(body) }));
  };

  it("lists a VDA Ledger memo under its signer, read from Solana, not from the request", async () => {
    await load(true);
    anchorTx.mockResolvedValue({ signature: SIG, memo: `vda-ledger:v1:fy=2026-27:sha256=${"a".repeat(64)}`, signers: [REAL], blockTime: 1796299995, slot: 1, ok: true });
    const res = await post({ signature: SIG, wallet: "someone else" });
    expect(await res.json()).toEqual({ listed: true, new: true });
    expect(sent.at(-1)).toEqual([["LPUSH", "proofs", JSON.stringify({ signature: SIG, wallet: REAL, fy: "2026-27", blockTime: 1796299995 })]]);
  });

  it("refuses what isn't a signature, and a transaction that isn't a VDA Ledger proof", async () => {
    await load(true);
    const bad = await post({ signature: "x" });
    expect([bad.status, await bad.json()]).toEqual([400, { error: "That isn't a Solana transaction signature." }]);
    anchorTx.mockResolvedValue({ signature: SIG, memo: "gm", signers: [REAL], blockTime: 1, slot: 1, ok: true });
    const other = await post({ signature: SIG });
    expect([other.status, await other.json()]).toEqual([422, { error: "Not a VDA Ledger proof." }]);
    anchorTx.mockResolvedValue({ signature: SIG, memo: `vda-ledger:v1:fy=2026-27:sha256=${"a".repeat(64)}`, signers: [REAL], blockTime: 1, slot: 1, ok: false });
    expect((await post({ signature: SIG })).status).toBe(422);
  });
});
