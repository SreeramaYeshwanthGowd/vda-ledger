import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { computeReport, perSaleTaxInr, taxParts, type RateSeries, type Swap } from "../tax";
import { answerBadges, perSaleLine, strictLine, taxChangeText } from "../answer";
import { liquidityNote, unpricedNote } from "../holdings";

// Golden fixtures (judge round 1): R1-4 the per-sale reading, R1-6 the answer's wording, R1-9 the holdings cap,
// R1-14 the float tolerance and the rate limit behind a shared address. Worked out by hand below.

vi.mock("server-only", () => ({}));
const walletBalances = vi.fn();
const tokenUsdNow = vi.fn();
const tokenInfo = vi.fn();
vi.mock("@/lib/solana-rpc", () => ({ walletBalances: (w: string) => walletBalances(w) }));
vi.mock("@/lib/coingecko", async (orig) => ({
  ...(await orig<typeof import("@/lib/coingecko")>()),
  tokenUsdNow: (m: string[]) => tokenUsdNow(m),
  tokenInfo: (m: string[]) => tokenInfo(m),
}));

describe("golden R1-4: the per-sale reading next to the per-lot headline", () => {
  it("one sale over two lots (tax.golden.json one-sale-two-lots-nil-per-line): headline ₹249.60, per sale ₹0", () => {
    // 20 JUP sold for ₹3,200 from lots of ₹800 and ₹2,400: per line 800 + 0 = 800 (tax 249.60); netted, 3,200 - 3,200 = 0.
    const t = { incomeInr: 800, incomePerSaleInr: 0, totalTaxInr: 249.6 };
    expect(perSaleTaxInr(t)).toBe(0);
    expect(perSaleLine(perSaleTaxInr(t), t.totalTaxInr)).toBe(
      "If your CA nets lots within one sale: ₹0. This page puts each purchase lot on its own line (the form takes one purchase date per line), the cautious reading.",
    );
  });

  it("per-sale income ₹2,000 against ₹2,800 per line: 30% + 4% = ₹624; the same figure says nothing", () => {
    expect(perSaleTaxInr({ incomePerSaleInr: 2000 })).toBe(624);
    expect(perSaleLine(873.6, 873.6)).toBeNull();
    expect(perSaleLine(873, 873.6)).toBeNull(); // under a rupee apart
  });
});

describe("golden R1-6: the answer's wording", () => {
  it("₹71, all of it from estimated prices: no '₹0 certain' badge", () => {
    // incomeFromEstimatedCostInr 228 x 0.312 = 71.1 -> 71: estimated 71, certain 0.
    const parts = taxParts({ totalTaxInr: 71, incomeFromUnknownCostInr: 0, incomeFromEstimatedCostInr: 228 } as never);
    expect(answerBadges(parts)).toEqual([{ variant: "info", label: "₹71 from estimated purchase prices" }]);
  });

  it("the busy sample's three parts (5 Dec): each badge, certain first", () => {
    expect(answerBadges({ total: 572342, certain: 397317, estimated: 170913, zeroCost: 4112 })).toEqual([
      { variant: "success", label: "₹3,97,317 certain" },
      { variant: "info", label: "₹1,70,913 from estimated purchase prices" },
      { variant: "warning", label: "₹4,112 from tokens counted at ₹0 cost" },
    ]);
    expect(answerBadges({ total: 100, certain: 100, estimated: 0, zeroCost: 0 })).toEqual([]); // all certain: no badges
  });

  it("the strict line says which figure to file", () => {
    expect(strictLine(7301)).toBe("Counting every token we can't trace at ₹0 cost, the strictest reading, it would be ₹7,301. File with the estimate unless you can't show what you paid.");
  });

  it("after Apply: the change in words, next to the button", () => {
    expect(taxChangeText(71, 818)).toBe("Tax changed ₹71 → ₹818");
    expect(taxChangeText(71, 71.2)).toBe("Tax unchanged at ₹71");
  });

  it("a holding big next to its market: its share of the market, and what a sale would do", () => {
    // ₹1,99,945 held, ₹35,87,326 in the token's pools (at ₹1 per USD): 1,99,945 / 35,87,326 = 5.57% -> 5.6%.
    expect(liquidityNote(199945, 3587326, 1)).toBe("about 5.6% of this token's market; a sale this size would move the price");
    // ₹4,500 against ₹90,000: exactly 5%.
    expect(liquidityNote(4500, 1000, 90)).toBe("about 5% of this token's market; a sale this size would move the price");
    // More than the whole pool (₹2,21,107 against ₹45,000).
    expect(liquidityNote(221107, 500, 90)).toBe("worth more than this token's whole market (about ₹45,000); a sale this size would move the price");
    expect(liquidityNote(4499, 1000, 90)).toBeNull();
  });
});

describe("golden R1-9: holdings over the 150 that get priced", () => {
  const SOL = "So11111111111111111111111111111111111111112";
  const mint = (i: number) => `Mint${String(i).padStart(3, "0")}`;

  it("160 balances, all priced upstream: 10 weren't priced (over 150 held), not 'have no market price'; open lots first", async () => {
    const held = new Map<string, number>([[SOL, 1], ...Array.from({ length: 159 }, (_, i) => [mint(i), 1] as [string, number])]);
    walletBalances.mockResolvedValue(held);
    tokenUsdNow.mockImplementation(async (ms: string[]) => Object.fromEntries(ms.map((m) => [m, 1])));
    tokenInfo.mockImplementation(async (ms: string[]) => new Map(ms.map((m) => [m, { symbol: m }])));
    const { loadHoldings } = await import("../report-data");
    const h = await loadHoldings(["W"], [mint(158), mint(157)]);
    const asked: string[] = tokenUsdNow.mock.calls[0][0];
    expect(asked).toHaveLength(150);
    expect(asked.slice(0, 3)).toEqual([SOL, mint(158), mint(157)]); // SOL, then tokens with open lots
    expect(h.unpricedCount).toBe(0);
    expect(h.overCapCount).toBe(10);
    expect(unpricedNote(h)).toBe("10 tokens weren't priced (over 150 held) and are left out.");
  });

  it("the note in each case", () => {
    expect(unpricedNote({ unpricedCount: 1, overCapCount: 0 })).toBe("1 token has no market price and is left out.");
    expect(unpricedNote({ unpricedCount: 3, overCapCount: 0 })).toBe("3 tokens have no market price and are left out.");
    expect(unpricedNote({ unpricedCount: 0, overCapCount: 1 })).toBe("1 token wasn't priced (over 150 held) and is left out.");
    expect(unpricedNote({ unpricedCount: 3, overCapCount: 10 })).toBe("3 tokens have no market price, and 10 weren't priced (over 150 held); they're left out.");
    expect(unpricedNote({ unpricedCount: 0, overCapCount: 0 })).toBe("");
  });
});

describe("golden R1-14: float tolerance", () => {
  it("buy 4,194,304, 0.3 and 100 of X; sell 4,194,304.3, then 100: exactly 3 lines", () => {
    // In floating point 4194304.3 - 4194304 is 0.29999999981, so 0.3 - that leaves 1.9e-10 of the second lot. That's
    // rounding, not a purchase: the second sale must take its 100 from the third lot alone (one line, not two).
    let n = 0;
    const s = (time: string, sold: [string, number], bought: [string, number]): Swap => ({
      id: `f${++n}`,
      txHash: `f${n}`,
      time,
      wallet: "W",
      sold: { mint: sold[0], symbol: sold[0], amount: sold[1], usdPrice: 1 },
      bought: { mint: bought[0], symbol: bought[0], amount: bought[1], usdPrice: 1 },
    });
    const swaps = [
      s("2026-05-01T00:00:00Z", ["USDC", 4194304], ["X", 4194304]),
      s("2026-05-02T00:00:00Z", ["USDC", 0.3], ["X", 0.3]),
      s("2026-05-03T00:00:00Z", ["USDC", 100], ["X", 100]),
      s("2026-06-01T00:00:00Z", ["X", 4194304.3], ["USDC", 4194304.3]),
      s("2026-07-01T00:00:00Z", ["X", 100], ["USDC", 100]),
    ];
    const rows = computeReport(swaps, [[0, 80]] as RateSeries, "2026-27", [{ mint: "USDC", inrPerToken: 80 }]).rows.filter((r) => r.mint === "X");
    expect(rows).toHaveLength(3);
    expect(rows.map((r) => [r.acquiredOn, r.transferredOn])).toEqual([
      ["2026-05-01", "2026-06-01"],
      ["2026-05-02", "2026-06-01"],
      ["2026-05-03", "2026-07-01"],
    ]);
  });

  it("but a token's smallest real unit is not rounding: 2,347,742.816895 sold from lots of 2,347,742.816894 and 0.000001 gives 2 lines", () => {
    // From the busy sample (Leverd, 11 Oct 2026): 0.000001 is one unit of a 6-decimal token, 2,000 times what a double
    // can be off by at 2.3 million (about 5e-10). It was bought (the feed says for $14.325, ₹1,146 at ₹80) and sold, so it
    // has its line: cost ₹1,146, sale ₹0 (the sale's value goes by amount), a ₹1,146 loss the law ignores.
    const swaps: Swap[] = [
      { id: "a", txHash: "a", time: "2026-10-11T01:00:00Z", wallet: "W", sold: { mint: "USDC", symbol: "USDC", amount: 1000, usdPrice: 1 }, bought: { mint: "L", symbol: "L", amount: 2347742.816894, usdPrice: 1000 / 2347742.816894 } },
      { id: "b", txHash: "b", time: "2026-10-11T02:00:00Z", wallet: "W", sold: { mint: "USDC", symbol: "USDC", amount: 14.325, usdPrice: 1 }, bought: { mint: "L", symbol: "L", amount: 0.000001, usdPrice: 14325000 } },
      { id: "c", txHash: "c", time: "2026-10-11T03:00:00Z", wallet: "W", sold: { mint: "L", symbol: "L", amount: 2347742.816895, usdPrice: 0 }, bought: { mint: "USDC", symbol: "USDC", amount: 500, usdPrice: 1 } },
    ];
    const rows = computeReport(swaps, [[0, 80]] as RateSeries, "2026-27", [{ mint: "USDC", inrPerToken: 80 }]).rows.filter((r) => r.mint === "L");
    expect(rows.map((r) => [r.costInr, r.considerationInr, r.gainInr])).toEqual([
      [80000, 40000, -40000],
      [1146, 0, -1146],
    ]);
  });
});

describe("golden R1-14: the rate limit behind a shared address (a blink proxy)", () => {
  const req = (ip: string) => new NextRequest("http://localhost/", { headers: { "x-forwarded-for": ip } });

  it("one address, many wallets: each wallet has its own 30 an hour; the address as a whole 300", async () => {
    const { rateLimited } = await import("../ratelimit");
    for (let i = 0; i < 31; i++) expect(rateLimited(req("198.51.100.1"), "t1", `acct${i}`)).toBe(false);
    for (let i = 31; i < 300; i++) rateLimited(req("198.51.100.1"), "t1", `acct${i}`);
    expect(rateLimited(req("198.51.100.1"), "t1", "acct-next")).toBe(true); // the 301st from that address
  });

  it("one wallet from many addresses: the 31st in an hour is refused", async () => {
    const { rateLimited } = await import("../ratelimit");
    for (let i = 0; i < 30; i++) expect(rateLimited(req(`203.0.113.${i}`), "t2", "same")).toBe(false);
    expect(rateLimited(req("203.0.113.99"), "t2", "same")).toBe(true);
  });

  it("without a wallet, the address alone: 30 an hour, as before", async () => {
    const { rateLimited } = await import("../ratelimit");
    for (let i = 0; i < 30; i++) expect(rateLimited(req("192.0.2.200"), "t3")).toBe(false);
    expect(rateLimited(req("192.0.2.200"), "t3")).toBe(true);
  });
});
