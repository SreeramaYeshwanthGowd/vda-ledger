import { describe, expect, it, vi } from "vitest";
import { CoingeckoError, failureMessage, MISSING_KEY } from "./coingecko";

// coingecko.ts guards itself with "server-only", which throws outside a server bundle (vi.mock is hoisted).
vi.mock("server-only", () => ({}));

describe("failureMessage", () => {
  it("never shows the raw API error (path, status, response body) to the person", () => {
    const raw = new CoingeckoError('Coingecko 429 on /onchain/networks/solana/wallets/x/trades: {"status":{"error_code":429}}', 429);
    const msg = failureMessage(raw);
    expect(msg).toMatch(/busy right now\. Try again in a minute\./);
    expect(msg).not.toMatch(/onchain|error_code|429/);
  });

  it("points someone running it themselves at the key setting", () => {
    expect(failureMessage(new CoingeckoError(MISSING_KEY, 500))).toBe(MISSING_KEY);
    expect(failureMessage(new CoingeckoError("Coingecko 401 on /x: bad key", 401))).toMatch(/COINGECKO_API_KEY in \.env\.local/);
  });

  it("covers upstream hiccups and anything else without leaking details", () => {
    expect(failureMessage(new CoingeckoError("Coingecko 502 on /x: <html>", 502))).toMatch(/had a problem with this wallet/);
    expect(failureMessage(new TypeError("fetch failed"))).toMatch(/Something went wrong reading this wallet/);
  });
});
