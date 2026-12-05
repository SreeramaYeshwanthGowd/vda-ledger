import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Golden fixtures for the Coingecko client (F7): a bounded cache, one request per path at a time, a
// failed price batch that doesn't lose the others, and an overall deadline inside Vercel's 60 s.

vi.mock("server-only", () => ({}));
vi.stubEnv("COINGECKO_API_KEY", "test-key");
const cgmod = await import("../coingecko");
const { BoundedCache, CALL_DEADLINE_MS, CoingeckoError, tokenInfo, tokenUsdNow, tokenSymbols } = cgmod;

const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
const prices = (p: Record<string, string>) => ok({ data: { attributes: { token_prices: p } } });
const mints = (n: number, tag: string) => Array.from({ length: n }, (_, i) => `${tag}${String(i).padStart(3, "0")}`);

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("golden: Coingecko client (F7)", () => {
  it("the cache holds 500 entries: the 501st drops only the oldest", () => {
    const c = new BoundedCache<number>(500);
    for (let i = 1; i <= 501; i++) c.set(`k${i}`, i, 60_000);
    expect(c.size).toBe(500);
    expect(c.get("k1")).toBeUndefined();
    expect(c.get("k2")).toBe(2);
    expect(c.get("k501")).toBe(501);
  });

  it("an entry past its time is gone", () => {
    vi.useFakeTimers();
    const c = new BoundedCache<string>(10);
    c.set("a", "x", 1000);
    vi.advanceTimersByTime(999);
    expect(c.get("a")).toBe("x");
    vi.advanceTimersByTime(1);
    expect(c.get("a")).toBeUndefined();
  });

  it("two identical requests at once make one call", async () => {
    let release!: (r: Response) => void;
    fetchMock.mockImplementation(() => new Promise<Response>((r) => (release = r)));
    const a = tokenSymbols(["DEDUPE1"]);
    const b = tokenSymbols(["DEDUPE1"]);
    await Promise.resolve();
    release(ok({ data: [{ attributes: { address: "DEDUPE1", symbol: "DD" } }] }));
    expect([...(await a)]).toEqual([["DEDUPE1", "DD"]]);
    expect([...(await b)]).toEqual([["DEDUPE1", "DD"]]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("token info keeps the symbol, logo and pool reserves from one /tokens/multi call (F8)", async () => {
    // Field names as a live response has them (checked 5 Dec 2026): image_url, total_reserve_in_usd as a string.
    fetchMock.mockResolvedValue(
      ok({
        data: [
          { attributes: { address: "INFO001", symbol: "ELON", image_url: "https://coin-images.coingecko.com/coins/images/1/large/e.jpg", total_reserve_in_usd: "13179.42411426153" } },
          { attributes: { address: "INFO002", symbol: "NOPIC", image_url: "missing.png", total_reserve_in_usd: null } },
        ],
      }),
    );
    const info = await tokenInfo(["INFO001", "INFO002"]);
    expect(info.get("INFO001")).toEqual({ symbol: "ELON", imageUrl: "https://coin-images.coingecko.com/coins/images/1/large/e.jpg", reserveUsd: 13179.42411426153 });
    expect(info.get("INFO002")).toEqual({ symbol: "NOPIC" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/onchain/networks/solana/tokens/multi/INFO001,INFO002");
  });

  it("a report a minute later reuses the rupee rates and daily prices up to now (F9)", async () => {
    // The ranges end "now"; the request ends on the next whole hour, so it's the same request all hour long.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-05T06:10:00Z"));
    fetchMock.mockImplementation(async (url: string) =>
      url.includes("market_chart") ? ok({ prices: [[Date.parse("2026-12-05T00:00:00Z"), 90]] }) : ok({ data: { attributes: { ohlcv_list: [[Date.parse("2026-12-05T00:00:00Z") / 1000, 1, 1, 1, 2, 0]] } } }),
    );
    const from = new Date("2025-03-31T18:30:00Z");
    await cgmod.usdInrRates(from, new Date());
    await cgmod.tokenUsdDaily("HOURMINT", from, new Date());
    vi.setSystemTime(new Date("2026-12-05T06:11:30Z"));
    await cgmod.usdInrRates(from, new Date());
    await cgmod.tokenUsdDaily("HOURMINT", from, new Date());
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const end = Math.floor(Date.parse("2026-12-05T07:00:00Z") / 1000);
    expect(String(fetchMock.mock.calls[0][0])).toContain(`to=${end}`);
    expect(String(fetchMock.mock.calls[1][0])).toContain(`before_timestamp=${end + 86_400}`);
  });

  it("current prices: a batch that fails doesn't lose the other batch's prices", async () => {
    // 31 tokens: one batch of 30 (answers), one of 1 (refused with 400, not retried).
    const first = mints(30, "OKA");
    fetchMock.mockImplementation(async (url: string) =>
      url.includes("BADA000") ? new Response("bad", { status: 400 }) : prices(Object.fromEntries(first.map((m) => [m, "2"]))),
    );
    const out = await tokenUsdNow([...first, "BADA000"]);
    expect(Object.keys(out)).toHaveLength(30);
    expect(out.OKA000).toBe(2);
    expect(out.BADA000).toBeUndefined();
  });

  it("current prices: if every batch fails, it says so", async () => {
    fetchMock.mockResolvedValue(new Response("bad", { status: 400 }));
    await expect(tokenUsdNow(["ALLBAD1"])).rejects.toBeInstanceOf(CoingeckoError);
  });

  it("a hung upstream gives up within 45 s, retries included", async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation((_url: string, init: { signal: AbortSignal }) => new Promise((_, reject) => init.signal.addEventListener("abort", () => reject(new Error("aborted")))));
    let settled: unknown = "pending";
    const call = tokenSymbols(["HUNG001"]).then(
      (v) => (settled = v),
      (e) => (settled = e),
    );
    await vi.advanceTimersByTimeAsync(CALL_DEADLINE_MS - 1);
    expect(settled).toBe("pending");
    await vi.advanceTimersByTimeAsync(1);
    await call;
    expect(CALL_DEADLINE_MS).toBe(45_000);
    // tokenSymbols treats symbols as cosmetic: the failure becomes an empty map, after the deadline.
    expect(settled).toEqual(new Map());
    expect(fetchMock.mock.calls.length).toBeGreaterThanOrEqual(2);
  });
});
