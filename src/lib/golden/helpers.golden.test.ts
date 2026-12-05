import { afterEach, describe, expect, it, vi } from "vitest";
import { channelLabel, perToken } from "../format";
import { phantomBrowseLink, solflareBrowseLink } from "../links";
import { env, positiveInt } from "../env";
import { shareMeta, sharePostText } from "../share-text";
import { CREDIT_TEXT, CREDIT_URL } from "../credit";
import { SAMPLES, SAMPLE_WALLETS } from "../samples";
import { isAddress } from "../address";

// Golden fixtures for the small helpers the screens use: a per-token rupee price, the wallet-app links, settings,
// the per-network limit, the share texts, the Coingecko credit and the sample wallets.

vi.mock("server-only", () => ({}));
const { overLimit } = await import("../ratelimit");

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("golden: a price per token in rupees", () => {
  it("₹1 and up like any rupee amount (paise only when there are some); under ₹1 to four significant digits, never as 1e-7", () => {
    expect(perToken(80)).toBe("₹80");
    expect(perToken(1)).toBe("₹1");
    expect(perToken(1234.5)).toBe("₹1,234.50");
    expect(perToken(100000)).toBe("₹1,00,000");
    expect(perToken(0.5)).toBe("₹0.5");
    expect(perToken(0.123456)).toBe("₹0.1235");
    expect(perToken(0.00001)).toBe("₹0.00001");
    expect(perToken(0.00000012346)).toBe("₹0.0000001235"); // a memecoin's price: JavaScript alone would write 1.235e-7
  });
});

describe("golden: open this page in a wallet app", () => {
  // Phantom: https://phantom.app/ul/browse/<url>?ref=<ref>; Solflare: https://solflare.com/ul/v1/browse/<url>?ref=<ref>,
  // both URL-encoded, ref = the site's origin.
  const page = "https://vda-ledger.vercel.app/?wallet=W1&fy=2026-27";
  it("encodes the page and names the site as ref", () => {
    expect(phantomBrowseLink(page)).toBe("https://phantom.app/ul/browse/https%3A%2F%2Fvda-ledger.vercel.app%2F%3Fwallet%3DW1%26fy%3D2026-27?ref=https%3A%2F%2Fvda-ledger.vercel.app");
    expect(solflareBrowseLink(page)).toBe("https://solflare.com/ul/v1/browse/https%3A%2F%2Fvda-ledger.vercel.app%2F%3Fwallet%3DW1%26fy%3D2026-27?ref=https%3A%2F%2Fvda-ledger.vercel.app");
  });
});

describe("golden: settings", () => {
  it("an empty setting is no setting", () => {
    vi.stubEnv("VDA_TEST_SETTING", "");
    expect(env("VDA_TEST_SETTING")).toBeUndefined();
    vi.stubEnv("VDA_TEST_SETTING", "x");
    expect(env("VDA_TEST_SETTING")).toBe("x");
  });

  it("a limit must be a whole number above zero, else the default", () => {
    expect([positiveInt("30", 5), positiveInt(" 7 ", 5), positiveInt("", 5), positiveInt(undefined, 5), positiveInt("0", 5), positiveInt("-3", 5), positiveInt("2.5", 5), positiveInt("abc", 5)]).toEqual([
      30, 7, 5, 5, 5, 5, 5, 5,
    ]);
  });
});

describe("golden: requests per network per hour", () => {
  it("the limit is per route; the oldest request stops counting an hour later", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-05T06:00:00Z"));
    expect([overLimit("ip1", "golden-a", 2), overLimit("ip1", "golden-a", 2), overLimit("ip1", "golden-a", 2)]).toEqual([false, false, true]);
    expect(overLimit("ip1", "golden-b", 2)).toBe(false);
    expect(overLimit("ip2", "golden-a", 2)).toBe(false);
    vi.setSystemTime(new Date("2026-12-05T07:00:00Z"));
    expect(overLimit("ip1", "golden-a", 2)).toBe(false);
  });
});

describe("golden: share texts", () => {
  it("the post", () => {
    expect(sharePostText("2026-27", 572342, 1341)).toBe("My Solana trades for FY 2026-27: about ₹5,72,342 in tax under India's 30% rule, from 1,341 swaps. Check yours:");
    expect(sharePostText("2026-27", 0, 1)).toBe("My Solana trades for FY 2026-27: no tax due on 1 swap. Check yours:");
  });

  it("the shared page's title and description (what X shows under the card)", () => {
    expect(shareMeta("2026-27", 572342, 1341)).toEqual({
      title: "About ₹5,72,342 in crypto tax for FY 2026-27",
      description: "Worked out from 1,341 Solana swaps, each priced at the moment it happened, in rupees at that day's rate. Check your own wallet on VDA Ledger.",
    });
    expect(shareMeta("2025-26", 0, 1)).toEqual({
      title: "No crypto tax due for FY 2025-26",
      description: "Worked out from 1 Solana swap, priced at the moment it happened, in rupees at that day's rate. Check your own wallet on VDA Ledger.",
    });
  });
});

describe("golden: /stats channel badges", () => {
  it("counts in words, one or many", () => {
    expect(channelLabel("Website", 1, 1)).toBe("Website: 1 wallet, 1 report");
    expect(channelLabel("Blink", 0, 0)).toBe("Blink: 0 wallets, 0 reports");
    expect(channelLabel("Telegram", 1200, 3456)).toBe("Telegram: 1,200 wallets, 3,456 reports");
  });
});

describe("golden: Coingecko credit and sample wallets", () => {
  it("the credit line and its link", () => {
    // R1-5: the attribution guide approves "Data provided by Coingecko" for its price data only; "Powered by Coingecko API"
    // covers on-chain data too, which is most of what this app uses.
    expect(CREDIT_TEXT).toBe("Powered by Coingecko API");
    expect(new URL(CREDIT_URL).host).toBe("www.coingecko.com");
    expect(new URL(CREDIT_URL).searchParams.get("utm_source")).toBe("vda-ledger");
  });

  it("two sample wallets, both real addresses, both kept out of usage counts", () => {
    expect(SAMPLES.map((s) => s.label)).toEqual(["Try a casual trader", "Try a busy memecoin trader"]);
    expect(SAMPLES.every((s) => isAddress(s.address) && SAMPLE_WALLETS.has(s.address))).toBe(true);
  });
});
