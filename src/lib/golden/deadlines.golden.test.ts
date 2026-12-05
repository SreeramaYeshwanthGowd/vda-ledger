import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

// Golden fixtures (judge round 1, R1-7 and R1-8): every wait has an end.
// - A blink press answers within its 15 s budget, counting the store lookup (which can take up to 2 s) inside it.
// - The record route keeps a still-running report alive after answering (Next's after()), as the blink route does.
// - Helius hanging on every attempt can't hold a report past 25 s: its swaps count as not checked.
// - A hung Upstash call is given up after 3 s: counting must never hold a request.
// All with fake timers: "by 15.0 s" means the answer is there when the clock reaches 15,000 ms and not before.

vi.mock("server-only", () => ({}));
const after = vi.fn();
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (f: () => unknown) => after(f) }));
const buildReport = vi.fn();
vi.mock("@/lib/report-data", async () => ({ isAddress: (await import("@/lib/address")).isAddress, buildReport: (...a: unknown[]) => buildReport(...a) }));
vi.mock("@/lib/result-store", () => ({ resultStore: { get: async () => null, set: async () => {} } }));
vi.mock("@/lib/solana-rpc", () => ({ rpc: vi.fn() }));

const { BUDGET_MS, press } = await import("../blink");

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const never = () => new Promise<never>(() => {});

describe("golden R1-7: the blink's 15 s include the store lookup", () => {
  it("store answers (empty) after 1.9 s, the report never finishes: 'working' at 15.0 s, not at 16.9 s", async () => {
    vi.useFakeTimers();
    const store = { get: () => new Promise<null>((r) => setTimeout(() => r(null), 1900)), set: async () => {} };
    let answer: { kind: string } | null = null;
    void press("k", new Map(), store, never, BUDGET_MS).then((p) => (answer = p));
    await vi.advanceTimersByTimeAsync(14_999);
    expect(answer).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(answer).toMatchObject({ kind: "working" });
  });

  it("a store that never answers is given up after 2 s, and the report gets the other 13 s: 'working' at 15.0 s", async () => {
    vi.useFakeTimers();
    const store = { get: never, set: async () => {} };
    let answer: { kind: string } | null = null;
    void press("k2", new Map(), store, never, BUDGET_MS).then((p) => (answer = p));
    await vi.advanceTimersByTimeAsync(15_000);
    expect(answer).toMatchObject({ kind: "working" });
  });

  it("the record route answers 'still reading' at 15 s and keeps the report running with after()", async () => {
    vi.useFakeTimers();
    buildReport.mockImplementation(never);
    const record = await import("@/app/api/actions/tax/record/route");
    const res = record.POST(
      new NextRequest("http://localhost/api/actions/tax/record?fy=2026-27", {
        method: "POST",
        headers: { "x-forwarded-for": "192.0.2.130" },
        body: JSON.stringify({ account: "H4osqQzpS9NMywUemGAdytntePEtP1ZvSrsSoW1bVRRC" }),
      }),
    );
    await vi.advanceTimersByTimeAsync(15_000);
    expect(await (await res).json()).toEqual({ message: "Still reading this wallet's swaps. Press Check again first, then Record on Solana." });
    expect(after).toHaveBeenCalledTimes(1);
    expect(typeof after.mock.calls[0][0]).toBe("function");
  });
});

describe("golden R1-8: Helius and Upstash can't hold a request", () => {
  it("Helius hanging on every attempt: chainDeltas resolves by 25 s, every signature counted as not checked", async () => {
    vi.useFakeTimers();
    vi.stubEnv("HELIUS_API_KEY", "k");
    const fetch = vi.fn(never); // ignores its abort signal too: the deadline mustn't depend on it
    vi.stubGlobal("fetch", fetch);
    const { chainDeltas } = await import("../onchain");
    let out: { failed: number; deltas: Map<string, unknown> } | null = null;
    void chainDeltas("W", ["s1", "s2", "s3"]).then((r) => (out = r));
    await vi.advanceTimersByTimeAsync(24_999);
    expect(out).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(out).toMatchObject({ failed: 3 });
    expect(out!.deltas.size).toBe(0);
  });

  it("a hung Upstash pipeline is given up by 3 s: the stats read comes back as zeros", async () => {
    vi.useFakeTimers();
    vi.resetModules();
    vi.stubEnv("KV_REST_API_URL", "https://kv.example");
    vi.stubEnv("KV_REST_API_TOKEN", "t");
    vi.stubGlobal("fetch", vi.fn(never));
    const { readStats, recordProof } = await import("../stats");
    let stats: { wallets: number } | null = null;
    let listed: boolean | null = null;
    void readStats().then((s) => (stats = s));
    void recordProof({ signature: "s", wallet: "w", fy: "2026-27", blockTime: null }).then((r) => (listed = r));
    await vi.advanceTimersByTimeAsync(2_999);
    expect(stats).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(stats).toMatchObject({ wallets: 0, proofs: [] });
    expect(listed).toBe(false);
  });
});
