import { afterEach, describe, expect, it, vi } from "vitest";

// Golden fixture (F9): finished blink results kept in Upstash (Redis REST) for 10 minutes, shared by every instance.

vi.mock("server-only", () => ({}));
const { upstashStore } = await import("../result-store");
const { RESULT_TTL_MS } = await import("../blink");

const summary = {
  totals: { considerationInr: 20000, costInr: 8000, incomeInr: 12000, incomeFromUnknownCostInr: 0, incomeFromEstimatedCostInr: 0, ignoredLossInr: 0, incomePerSaleInr: 12000, taxInr: 3600, cessInr: 144, totalTaxInr: 3744 },
  swapsInYear: 2,
  estimated: false,
  failedMints: 0,
  at: "2026-12-05T06:00:00.000Z",
};

afterEach(() => vi.unstubAllGlobals());

describe("golden: shared store for blink results (F9)", () => {
  it("SET with a 10-minute expiry, GET back the same result, under blink:<wallet>:<year>", async () => {
    const calls: { url: string; auth: string; body: unknown }[] = [];
    let saved: string | null = null;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: { headers: Record<string, string>; body: string }) => {
        const body = JSON.parse(init.body);
        calls.push({ url, auth: init.headers.authorization, body });
        if (body[0] === "SET") saved = body[2];
        return new Response(JSON.stringify({ result: body[0] === "GET" ? saved : "OK" }));
      }),
    );
    const store = upstashStore("https://example.upstash.io", "tkn");
    await store.set("W:2026-27", summary);
    expect(calls[0]).toEqual({ url: "https://example.upstash.io", auth: "Bearer tkn", body: ["SET", "blink:W:2026-27", JSON.stringify(summary), "PX", RESULT_TTL_MS] });
    expect(await store.get("W:2026-27")).toEqual(summary);
    expect(calls[1].body).toEqual(["GET", "blink:W:2026-27"]);
  });

  it("a store that fails or answers nothing is treated as empty, so the press carries on", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("down", { status: 500 })));
    expect(await upstashStore("https://example.upstash.io", "tkn").get("W:2026-27")).toBeNull();
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ result: null }))));
    expect(await upstashStore("https://example.upstash.io", "tkn").get("W:2026-27")).toBeNull();
  });
});
