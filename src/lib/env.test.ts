import { afterEach, describe, expect, it, vi } from "vitest";
import { env, positiveInt } from "./env";

// The modules below guard themselves with "server-only", which throws outside a server bundle.
vi.mock("server-only", () => ({}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("env", () => {
  it("treats an empty value, as left by copying .env.example, as not set", () => {
    vi.stubEnv("VDA_TEST_SETTING", "");
    expect(env("VDA_TEST_SETTING")).toBeUndefined();
  });

  it("returns a value that is set", () => {
    vi.stubEnv("VDA_TEST_SETTING", "https://rpc.example.com");
    expect(env("VDA_TEST_SETTING")).toBe("https://rpc.example.com");
  });

  it("returns undefined for a missing setting", () => {
    expect(env("VDA_TEST_SETTING_NEVER_SET")).toBeUndefined();
  });
});

describe("positiveInt", () => {
  it("falls back when the setting is empty, zero, negative or not a whole number", () => {
    for (const raw of [undefined, "", "0", "-5", "abc", "2.5"]) expect(positiveInt(raw, 30)).toBe(30);
  });

  it("reads a whole number", () => {
    expect(positiveInt("120", 30)).toBe(120);
  });
});

describe("settings copied from .env.example", () => {
  it("RATE_LIMIT_PER_HOUR= keeps the default of 30 an hour instead of refusing every request", async () => {
    vi.stubEnv("RATE_LIMIT_PER_HOUR", "");
    const { overLimit } = await import("./ratelimit");
    for (let i = 0; i < 30; i++) expect(overLimit("203.0.113.7", "report")).toBe(false);
    expect(overLimit("203.0.113.7", "report")).toBe(true);
  });

  it("a RATE_LIMIT_PER_HOUR that is set is used", async () => {
    vi.stubEnv("RATE_LIMIT_PER_HOUR", "2");
    const { overLimit } = await import("./ratelimit");
    expect([overLimit("ip", "b"), overLimit("ip", "b"), overLimit("ip", "b")]).toEqual([false, false, true]);
  });

  it("COINGECKO_API_KEY= stops with a message that says what to do, before any request", async () => {
    vi.stubEnv("COINGECKO_API_KEY", "");
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const { walletTrades } = await import("./coingecko");
    await expect(walletTrades("H4osqQzpS9NMywUemGAdytntePEtP1ZvSrsSoW1bVRRC", new Date("2026-11-01"), new Date("2026-11-02"))).rejects.toThrow(
      /COINGECKO_API_KEY is not set\. Copy \.env\.example to \.env\.local and add your key\./,
    );
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it("SOLANA_RPC_URL= falls back to Helius when there's a key, else the public RPC", async () => {
    const { rpcUrl } = await import("./solana-rpc");
    vi.stubEnv("SOLANA_RPC_URL", "");
    vi.stubEnv("HELIUS_API_KEY", "");
    expect(rpcUrl()).toBe("https://api.mainnet-beta.solana.com");
    vi.stubEnv("HELIUS_API_KEY", "test-key");
    expect(rpcUrl()).toBe("https://mainnet.helius-rpc.com/?api-key=test-key");
    vi.stubEnv("SOLANA_RPC_URL", "https://rpc.example.com");
    expect(rpcUrl()).toBe("https://rpc.example.com");
  });
});
