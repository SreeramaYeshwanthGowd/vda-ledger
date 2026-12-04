import { afterEach, describe, expect, it, vi } from "vitest";
import { BUDGET_MS, resultAction, shared, TIMED_OUT, within, workingAction, type Built } from "./blink";
import { inr } from "./format";
import { computeReport, type RateSeries, type Swap } from "./tax";

afterEach(() => {
  vi.useRealTimers();
});

/** A promise you settle by hand, like a report that finishes whenever the test says so. */
function later<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const ORIGIN = "https://vda-ledger.example";
const FY = "2026-27";

// One sale with a gain: bought BONK for $100, sold it for $250 (1 USD = ₹80).
const rates: RateSeries = [[Date.parse("2020-01-01"), 80]];
const leg = (mint: string, amount: number, usdPrice: number) => ({ mint, symbol: mint, amount, usdPrice });
const swaps: Swap[] = [
  { id: "a", txHash: "a", time: "2026-05-01T10:00:00Z", wallet: "W", sold: leg("USDC", 100, 1), bought: leg("BONK", 1000, 0.1) },
  { id: "b", txHash: "b", time: "2026-06-01T10:00:00Z", wallet: "W", sold: leg("BONK", 1000, 0.25), bought: leg("USDC", 250, 1) },
];
const built: Built = { report: computeReport(swaps, rates, FY), estimated: false, failedMints: 0 };

describe("within: a press never waits past the budget", () => {
  it("gives the result when the work is quick", async () => {
    await expect(within(Promise.resolve(42), 1000)).resolves.toBe(42);
  });

  it("stops waiting at the deadline, while the work carries on", async () => {
    vi.useFakeTimers();
    const work = later<string>();
    const answer = within(work.promise, BUDGET_MS);
    await vi.advanceTimersByTimeAsync(BUDGET_MS - 1);
    let settled = false;
    void answer.then(() => (settled = true));
    await Promise.resolve();
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await expect(answer).resolves.toBe(TIMED_OUT);
    work.resolve("done later");
    await expect(work.promise).resolves.toBe("done later");
  });

  it("passes a failure through rather than hiding it as a timeout", async () => {
    await expect(within(Promise.reject(new Error("price service down")), 1000)).rejects.toThrow("price service down");
  });

  it("leaves no timer behind once it has an answer", async () => {
    vi.useFakeTimers();
    await within(Promise.resolve(1), BUDGET_MS);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("shared: pressing again joins the run already going", () => {
  it("starts the report once for presses that overlap, and again after it finishes", async () => {
    const runs = new Map<string, Promise<string>>();
    const first = later<string>();
    const start = vi.fn(() => first.promise);
    const a = shared(runs, "W:2026-27", start);
    const b = shared(runs, "W:2026-27", start);
    expect(start).toHaveBeenCalledTimes(1);
    first.resolve("report");
    await expect(Promise.all([a, b])).resolves.toEqual(["report", "report"]);
    expect(runs.size).toBe(0);
    const again = vi.fn(() => Promise.resolve("fresh report"));
    await expect(shared(runs, "W:2026-27", again)).resolves.toBe("fresh report");
    expect(again).toHaveBeenCalledTimes(1);
  });

  it("keeps different wallets and years apart", () => {
    const runs = new Map<string, Promise<number>>();
    const start = vi.fn(() => new Promise<number>(() => {}));
    shared(runs, "W:2026-27", start);
    shared(runs, "W:2025-26", start);
    shared(runs, "X:2026-27", start);
    expect(start).toHaveBeenCalledTimes(3);
  });

  it("forgets a run that failed, so the next press tries again", async () => {
    const runs = new Map<string, Promise<number>>();
    await expect(shared(runs, "k", () => Promise.reject(new Error("429")))).rejects.toThrow("429");
    expect(runs.size).toBe(0);
    await expect(shared(runs, "k", () => Promise.resolve(7))).resolves.toBe(7);
  });

  it("a slow first look: the first press says 'still working', the next one gets the answer from the same run", async () => {
    vi.useFakeTimers();
    const runs = new Map<string, Promise<Built>>();
    const report = later<Built>();
    const build = vi.fn(() => report.promise);
    const press = () => within(shared(runs, `W:${FY}`, build), BUDGET_MS);

    const firstPress = press();
    await vi.advanceTimersByTimeAsync(BUDGET_MS);
    await expect(firstPress).resolves.toBe(TIMED_OUT);

    const secondPress = press();
    await vi.advanceTimersByTimeAsync(5_000);
    report.resolve(built);
    await expect(secondPress).resolves.toBe(built);
    expect(build).toHaveBeenCalledTimes(1);
  });
});

describe("the cards", () => {
  it("the answer card shows exactly the report's figures, and the signed image carries the same ones", async () => {
    const t = built.report.totals;
    expect(t.totalTaxInr).toBeGreaterThan(0);
    const card = await resultAction(ORIGIN, FY, built);
    expect(card.title).toBe(`You owe about ${inr(t.totalTaxInr)} for FY ${FY}`);
    expect(card.description).toContain(`30% of ${inr(t.incomeInr)} in taxable gains from ${built.report.swapsInYear} swaps`);
    expect(card.description).toMatch(/Data provided by Coingecko\.$/);
    const icon = new URL(card.icon);
    expect(icon.searchParams.get("tax")).toBe(String(Math.round(t.totalTaxInr)));
    expect(icon.searchParams.get("gains")).toBe(String(Math.round(t.incomeInr)));
    expect(icon.searchParams.get("sig")).toBeTruthy();
  });

  it("says when the trader lost money overall and still owes, and never says 'still due' when nothing is", async () => {
    // USDC bought earlier at ₹80, so spending it is neither gain nor loss. BONK gains ₹12,000; JUP loses ₹72,000.
    const usdc = [{ mint: "USDC", inrPerToken: 80 }];
    const buyBonk: Swap = { id: "1", txHash: "1", time: "2026-05-01T10:00:00Z", wallet: "W", sold: leg("USDC", 100, 1), bought: leg("BONK", 1000, 0.1) };
    const buyJup: Swap = { id: "2", txHash: "2", time: "2026-05-02T10:00:00Z", wallet: "W", sold: leg("USDC", 1000, 1), bought: leg("JUP", 1000, 1) };
    const sellBonk: Swap = { id: "3", txHash: "3", time: "2026-06-01T10:00:00Z", wallet: "W", sold: leg("BONK", 1000, 0.25), bought: leg("USDC", 250, 1) };
    const sellJup: Swap = { id: "4", txHash: "4", time: "2026-06-02T10:00:00Z", wallet: "W", sold: leg("JUP", 1000, 0.1), bought: leg("USDC", 100, 1) };

    const mixed = await resultAction(ORIGIN, FY, { report: computeReport([buyBonk, buyJup, sellBonk, sellJup], rates, FY, usdc), estimated: false, failedMints: 0 });
    expect(mixed.title).toBe(`You owe about ₹3,744 for FY ${FY}`);
    expect(mixed.description).toContain("Overall these swaps lost ₹60,000, and the tax is still due");

    const onlyLoss = await resultAction(ORIGIN, FY, { report: computeReport([buyJup, sellJup], rates, FY, usdc), estimated: false, failedMints: 0 });
    expect(onlyLoss.title).toBe(`No tax due on your swaps in FY ${FY}`);
    expect(onlyLoss.description).not.toMatch(/still due|lost/);
  });

  it("the still-working card has no figure at all, and offers Check again and the full report", async () => {
    const card = await workingAction(ORIGIN, FY);
    expect(`${card.title} ${card.description}`).not.toMatch(/₹|\d{2,}/);
    expect(new URL(card.icon).search).toBe(""); // the question card, not a signed result
    expect(card.links?.actions).toEqual([
      { type: "post", label: "Check again", href: `/api/actions/tax?fy=${FY}` },
      { type: "external-link", label: "Open the full report", href: `/api/actions/tax/open?fy=${FY}` },
    ]);
  });
});
