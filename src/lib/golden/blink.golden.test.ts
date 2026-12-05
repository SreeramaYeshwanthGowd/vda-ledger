import { afterEach, describe, expect, it, vi } from "vitest";
import { BUDGET_MS, memoryStore, press, RESULT_TTL_MS, resultAction, workingAction, type Built, type CardSummary } from "../blink";

afterEach(() => vi.useRealTimers());
import { computeReport, type Estimates, type ManualCost, type RateSeries, type Swap } from "../tax";

// Golden fixtures for the blink's cards: exact title, description and links for hand-worked reports.

const ORIGIN = "https://vda-ledger.example";
const FY = "2026-27";
const rates: RateSeries = [[Date.parse("2020-01-01"), 80]];
let n = 0;
const swap = (time: string, sold: [string, number, number], bought: [string, number, number]): Swap => ({
  id: `g${++n}`,
  txHash: `g${n}`,
  time,
  wallet: "W",
  sold: { mint: sold[0], symbol: sold[0], amount: sold[1], usdPrice: sold[2] },
  bought: { mint: bought[0], symbol: bought[0], amount: bought[1], usdPrice: bought[2] },
});
const built = (swaps: Swap[], manual: ManualCost[] = [], est?: Estimates, failedMints = 0): Built => ({
  report: computeReport(swaps, rates, FY, manual, est),
  estimated: !!est,
  failedMints,
});
const OPEN = { type: "external-link", label: "See every swap and download for ITR", href: `/api/actions/tax/open?fy=${FY}` };
const END = "Not tax advice. Data provided by Coingecko.";

describe("golden: blink cards", () => {
  it("a gain: title, sentence, links and a signed card with the same figures", async () => {
    // USDC spent with no purchase seen (₹0 cost, ₹8,000 gain) + BONK ₹8,000 -> ₹20,000 (₹12,000 gain).
    // Gains ₹20,000; tax 6,000 + 240 = ₹6,240.
    const card = await resultAction(ORIGIN, FY, built([swap("2026-05-01T10:00:00Z", ["USDC", 100, 1], ["BONK", 1000, 0.1]), swap("2026-06-01T10:00:00Z", ["BONK", 1000, 0.25], ["USDC", 250, 1])]));
    expect(card).toMatchObject({
      type: "action",
      title: "You owe about ₹6,240 for FY 2026-27",
      description: `30% of ₹20,000 in taxable gains from 2 swaps, plus a 4% cess. ${END}`,
      label: "Open the full report",
      links: { actions: [OPEN, { type: "transaction", label: "Record on Solana", href: "/api/actions/tax/record?fy=2026-27" }] },
    });
    const icon = new URL(card.icon);
    expect(icon.pathname).toBe("/api/actions/tax/card");
    expect([...icon.searchParams.keys()]).toEqual(["fy", "tax", "gains", "swaps", "sig"]);
    expect([icon.searchParams.get("fy"), icon.searchParams.get("tax"), icon.searchParams.get("gains"), icon.searchParams.get("swaps")]).toEqual(["2026-27", "6240", "20000", "2"]);
  });

  it("losses that can't lower the tax are named", async () => {
    // USDC typed at ₹80. BONK +₹12,000, JUP -₹4,000: tax on 12,000 = ₹3,744; ₹4,000 of losses ignored.
    const usdc = [{ mint: "USDC", inrPerToken: 80 }];
    const card = await resultAction(
      ORIGIN,
      FY,
      built(
        [
          swap("2026-05-01T10:00:00Z", ["USDC", 100, 1], ["BONK", 1000, 0.1]),
          swap("2026-05-02T10:00:00Z", ["USDC", 100, 1], ["JUP", 100, 1]),
          swap("2026-06-01T10:00:00Z", ["BONK", 1000, 0.25], ["USDC", 250, 1]),
          swap("2026-06-02T10:00:00Z", ["JUP", 100, 0.5], ["USDC", 50, 1]),
        ],
        usdc,
      ),
    );
    expect(card.title).toBe("You owe about ₹3,744 for FY 2026-27");
    expect(card.description).toBe(`30% of ₹12,000 in taxable gains from 4 swaps, plus a 4% cess. ₹4,000 of losses can't lower it: Indian law doesn't allow that. ${END}`);
  });

  it("one swap with an estimated cost: singular, and the estimated part in rupees", async () => {
    // 10 JUP sold for ₹4,000, cost estimated at the lowest price since first activity (₹250): gain 1,500, tax 450 + 18 = ₹468.
    const est: Estimates = { lots: [], series: { JUP: [[Date.parse("2026-05-01T00:00:00Z"), 250]] }, firstActivity: "2026-04-01T00:00:00Z" };
    const card = await resultAction(ORIGIN, FY, built([swap("2026-06-01T00:00:00Z", ["JUP", 10, 5], ["USDC", 50, 1])], [], est));
    expect(card.title).toBe("You owe about ₹468 for FY 2026-27");
    expect(card.description).toBe(
      `30% of ₹1,500 in taxable gains from 1 swap, plus a 4% cess. ₹468 of it uses estimated purchase prices; type in what you really paid on the website. ${END}`,
    );
  });

  it("prices that failed to load: says so, singular and plural", async () => {
    const swaps = [swap("2026-06-01T00:00:00Z", ["JUP", 10, 5], ["USDC", 50, 1])];
    expect((await resultAction(ORIGIN, FY, built(swaps, [], undefined, 1))).description).toContain(
      "Prices for 1 token couldn't be loaded just now, so it counts at ₹0 cost and the figure may be high. Check again in a minute.",
    );
    expect((await resultAction(ORIGIN, FY, built(swaps, [], undefined, 2))).description).toContain(
      "Prices for 2 tokens couldn't be loaded just now, so they count at ₹0 cost and the figure may be high. Check again in a minute.",
    );
  });

  it("no swaps, and a swap with no gain", async () => {
    const none = await resultAction(ORIGIN, FY, built([]));
    expect(none).toMatchObject({ title: "No swaps found in FY 2026-27", label: "Open VDA Ledger", links: { actions: [{ ...OPEN }] } });
    expect(new URL(none.icon).searchParams.get("tax")).toBe("0");
    const loss = await resultAction(ORIGIN, FY, built([swap("2026-06-01T00:00:00Z", ["JUP", 10, 5], ["USDC", 50, 1])], [{ mint: "JUP", inrPerToken: 500 }]));
    expect(loss.title).toBe("No tax due on your swaps in FY 2026-27");
    expect(loss.description).toBe(`Your swap made no gain. It still goes in your return, with income of ₹0. ${END}`);
  });

  it("F9: a slow first press says 'still reading'; the finished result is kept, so the next press anywhere gets it", async () => {
    vi.useFakeTimers();
    const store = memoryStore();
    let finish!: (b: Built) => void;
    const build = vi.fn(() => new Promise<Built>((r) => (finish = r)));
    const key = `W:${FY}`;

    // Press 1 on instance A: the report takes longer than the budget.
    const first = press(key, new Map(), store, build, BUDGET_MS);
    await vi.advanceTimersByTimeAsync(BUDGET_MS);
    const p1 = await first;
    expect(p1.kind).toBe("working");
    expect((await workingAction(ORIGIN, FY)).title).toBe("Still reading this wallet's swaps");

    // The work finishes after the answer; the result is stored with when it was worked out.
    finish(built([swap("2026-05-01T10:00:00Z", ["USDC", 100, 1], ["BONK", 1000, 0.1]), swap("2026-06-01T10:00:00Z", ["BONK", 1000, 0.25], ["USDC", 250, 1])]));
    await (p1 as { work: Promise<unknown> }).work;

    // Press 2 on instance B (its own, empty map of runs): the stored result, at once, and the report isn't built again.
    const p2 = await press(key, new Map(), store, build, BUDGET_MS);
    expect(p2.kind).toBe("result");
    const card = await resultAction(ORIGIN, FY, (p2 as { summary: CardSummary }).summary);
    expect(card.title).toBe("You owe about ₹6,240 for FY 2026-27");
    expect(build).toHaveBeenCalledTimes(1);
  });

  it("F9: a stored result is used for 10 minutes, then worked out again", async () => {
    vi.useFakeTimers();
    const store = memoryStore();
    const build = vi.fn(async () => built([]));
    await press("k", new Map(), store, build, BUDGET_MS);
    vi.advanceTimersByTime(RESULT_TTL_MS - 1);
    await press("k", new Map(), store, build, BUDGET_MS);
    expect(build).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    await press("k", new Map(), store, build, BUDGET_MS);
    expect(build).toHaveBeenCalledTimes(2);
    expect(RESULT_TTL_MS).toBe(600_000);
  });

  it("never a figure before the full report: the still-reading card has no rupees and no numbers", async () => {
    const card = await workingAction(ORIGIN, FY);
    expect(card.title).toBe("Still reading this wallet's swaps");
    expect(`${card.title} ${card.description} ${card.label}`).not.toMatch(/₹|\d/);
    expect(card.icon).toBe(`${ORIGIN}/api/actions/tax/card`);
  });
});
