import { describe, expect, it } from "vitest";
import golden from "./tax.golden.json";
import { advanceTaxLeft, advanceTaxSchedule, computeReport, estimateInputs, nextAdvanceTax, surchargeMayApply, toEfilingCsv, type Estimates, type ManualCost, type RateSeries, type Swap } from "../tax";

// Golden fixtures for the tax engine: inputs and expected outputs worked out by hand from the law and the
// form (see each case's `why`), not copied from the code. A case marked `todo` names the build item that
// makes it pass; until then it is expected to fail.

type Leg = [string, number, number];
interface Case {
  id: string;
  why: string;
  todo?: string;
  fy: string;
  rates?: [string, number][];
  manual?: ManualCost[];
  swaps: { time: string; sold: Leg; bought: Leg }[];
  estimates?: { lots: Estimates["lots"]; series: Record<string, [string, number][]>; firstActivity: string };
  rowsOf?: string[];
  rows?: Record<string, unknown>[];
  totals?: Record<string, number>;
  swapsInYear?: number;
  unpriced?: number;
  unknownCost?: unknown[];
  openLots?: Record<string, unknown>[];
  noOpenLotsOf?: string[];
}

const leg = ([mint, amount, usdPrice]: Leg) => ({ mint, symbol: mint, amount, usdPrice });
const series = (xs: [string, number][]): RateSeries => xs.map(([t, v]) => [Date.parse(t), v]);

export function runCase(c: Case) {
  const swaps: Swap[] = c.swaps.map((s, i) => ({ id: `s${String(i).padStart(2, "0")}`, txHash: `tx${i}`, time: s.time, wallet: "W", sold: leg(s.sold), bought: leg(s.bought) }));
  const rates = c.rates ? series(c.rates) : ([[Date.parse("2020-01-01"), 80]] as RateSeries);
  const est: Estimates | undefined = c.estimates
    ? { lots: c.estimates.lots, firstActivity: c.estimates.firstActivity, series: Object.fromEntries(Object.entries(c.estimates.series).map(([m, s]) => [m, series(s)])) }
    : undefined;
  return computeReport(swaps, rates, c.fy, c.manual ?? [], est);
}

function check(c: Case) {
  const r = runCase(c);
  if (c.rows) {
    const rows = c.rowsOf ? r.rows.filter((x) => c.rowsOf!.includes(x.mint)) : r.rows;
    expect(rows.length, "row count").toBe(c.rows.length);
    c.rows.forEach((want, i) => expect(rows[i], `row ${i}`).toMatchObject(want));
  }
  if (c.totals) expect(r.totals).toMatchObject(c.totals);
  if (c.swapsInYear !== undefined) expect(r.swapsInYear).toBe(c.swapsInYear);
  if (c.unpriced !== undefined) expect(r.unpriced).toHaveLength(c.unpriced);
  if (c.unknownCost) expect(r.unknownCost).toEqual(c.unknownCost);
  if (c.openLots) {
    const mints = new Set(c.openLots.map((l) => l.mint));
    const lots = r.openLots.filter((l) => mints.has(l.mint));
    expect(lots.length).toBe(c.openLots.length);
    c.openLots.forEach((want, i) => expect(lots[i]).toMatchObject(want));
  }
  for (const m of c.noOpenLotsOf ?? []) expect(r.openLots.filter((l) => l.mint === m)).toEqual([]);
  // Every line is whole rupees, as the ITR form takes them.
  for (const row of r.rows) for (const k of ["costInr", "considerationInr", "gainInr", "incomeInr"] as const) expect(Number.isInteger(row[k]), `${k} whole`).toBe(true);
}

describe("golden: tax engine", () => {
  for (const c of golden.cases as unknown as Case[]) {
    (c.todo ? it.fails : it)(`${c.id}${c.todo ? ` (until ${c.todo})` : ""}`, () => check(c));
  }
});

describe("golden: which tokens get arrival lots (F15 not taken; README 'Tokens with no visible purchase')", () => {
  // 100 JUP arrive 1 May (market ₹50), 100 bought by swap 1 Jun (₹100 each), 100 sold 1 Jul for ₹200 each.
  const swaps: Swap[] = [
    { id: "b", txHash: "b", time: "2026-06-01T00:00:00Z", wallet: "W", sold: { mint: "USDC", symbol: "USDC", amount: 125, usdPrice: 1 }, bought: { mint: "JUP", symbol: "JUP", amount: 100, usdPrice: 1.25 } },
    { id: "s", txHash: "s", time: "2026-07-01T00:00:00Z", wallet: "W", sold: { mint: "JUP", symbol: "JUP", amount: 100, usdPrice: 2.5 }, bought: { mint: "USDC", symbol: "USDC", amount: 250, usdPrice: 1 } },
  ];
  const rates: RateSeries = [[0, 80]];

  it("a token whose sales are covered by swap purchases needs no estimates: matched to the swap purchase (cost ₹10,000)", () => {
    expect(estimateInputs(swaps, rates, "2026-27")?.mints ?? []).not.toContain("JUP");
    const jup = computeReport(swaps, rates, "2026-27").rows.find((r) => r.mint === "JUP")!;
    expect(jup).toMatchObject({ costInr: 10000, considerationInr: 20000, incomeInr: 10000, costSource: "fifo" });
  });

  it("when arrival lots are given, they join the queue in time order: the May arrival is sold first (cost ₹5,000)", () => {
    const jup = computeReport(swaps, rates, "2026-27", [], { lots: [{ mint: "JUP", time: "2026-05-01T00:00:00Z", amount: 100, inrPerToken: 50 }], series: {}, firstActivity: "2026-05-01T00:00:00Z" }).rows.find(
      (r) => r.mint === "JUP",
    )!;
    expect(jup).toMatchObject({ costInr: 5000, incomeInr: 15000, costSource: "estimate", acquiredOn: "2026-05-01" });
  });
});

describe("golden: Schedule VDA file for the ITR", () => {
  it("has the form's seven columns, DD/MM/YYYY dates, whole rupees, nil for a loss, a blank unknown date and a Total line", () => {
    // JUP typed at Rs 100 (bought 1 Apr 2025): 10 sold for Rs 1,600 (income 600), 10 for Rs 800 (loss -> 0).
    // BONK with no known purchase: Rs 8,000 at Rs 0 cost. Total income 600 + 0 + 8,000 = 8,600.
    const c: Case = {
      id: "csv",
      why: "",
      fy: "2025-26",
      manual: [{ mint: "JUP", inrPerToken: 100, acquiredOn: "2025-04-01" }],
      swaps: [
        { time: "2025-07-01T00:00:00Z", sold: ["JUP", 10, 2], bought: ["USDC", 20, 1] },
        { time: "2025-08-01T00:00:00Z", sold: ["JUP", 10, 1], bought: ["USDC", 10, 1] },
        { time: "2025-08-15T00:00:00Z", sold: ["BONK", 1000, 0.1], bought: ["USDC", 100, 1] },
      ],
    };
    expect(toEfilingCsv(runCase(c)).split("\n")).toEqual([
      '"Sl. No.","Date of Acquisition","Date of Transfer","Head under which income to be taxed (Business Income/Capital Gain)","Cost of Acquisition","Consideration Received","Income from transfer of VDA (enter nil in case of loss)"',
      "1,01/04/2025,01/07/2025,Capital Gain,1000,1600,600",
      "2,01/04/2025,01/08/2025,Capital Gain,1000,800,0",
      "3,,15/08/2025,Capital Gain,0,8000,8000",
      ",,,,,Total,8600",
    ]);
    expect(toEfilingCsv(runCase(c), "Business Income").split("\n")[1]).toBe("1,01/04/2025,01/07/2025,Business Income,1000,1600,600");
  });
});

describe("golden: advance tax (s.208, s.211)", () => {
  it("is due 15% by 15 Jun, 45% by 15 Sep, 75% by 15 Dec and 100% by 15 Mar", () => {
    expect(advanceTaxSchedule("2026-27", 572308)).toEqual([
      { due: "2026-06-15", share: 0.15, cumulativeInr: 85846.2 },
      { due: "2026-09-15", share: 0.45, cumulativeInr: 257538.6 },
      { due: "2026-12-15", share: 0.75, cumulativeInr: 429231 },
      { due: "2027-03-15", share: 1, cumulativeInr: 572308 },
    ]);
  });

  it("applies from Rs 10,000 of tax, and only to the year still running", () => {
    const now = new Date("2026-12-05T06:00:00Z");
    expect(nextAdvanceTax("2026-27", 9999.99, now)).toBeNull();
    expect(nextAdvanceTax("2026-27", 10000, now)).toEqual({ due: "2026-12-15", share: 0.75, cumulativeInr: 7500 });
    expect(nextAdvanceTax("2025-26", 50000, now)).toBeNull();
  });

  it("takes off what's already paid (F10): ₹5,72,339 of tax, ₹2,00,000 paid -> ₹2,29,254 still to pay by 15 Dec", () => {
    // 75% of 5,72,339 = 4,29,254.25 due by 15 Dec; less 2,00,000 paid = 2,29,254.
    const next = nextAdvanceTax("2026-27", 572339, new Date("2026-12-05T06:00:00Z"))!;
    expect(next.due).toBe("2026-12-15");
    expect(advanceTaxLeft(next, 200000)).toBe(229254);
    expect(advanceTaxLeft(next, 0)).toBe(429254);
    expect(advanceTaxLeft(next, 500000)).toBe(0);
  });

  it("says a surcharge may apply from ₹50 lakh of taxable gains (F10)", () => {
    expect(surchargeMayApply(5_000_000)).toBe(true);
    expect(surchargeMayApply(4_999_999)).toBe(false);
  });

  it("goes by the date in India: 15 Dec is due until midnight IST, then 15 Mar is next, then nothing", () => {
    expect(nextAdvanceTax("2026-27", 572308, new Date("2026-12-15T18:29:00Z"))?.due).toBe("2026-12-15"); // 23:59 IST 15 Dec
    expect(nextAdvanceTax("2026-27", 572308, new Date("2026-12-15T18:30:00Z"))?.due).toBe("2027-03-15"); // 00:00 IST 16 Dec
    expect(nextAdvanceTax("2026-27", 572308, new Date("2027-03-15T18:30:00Z"))).toBeNull(); // 16 Mar IST
  });
});
