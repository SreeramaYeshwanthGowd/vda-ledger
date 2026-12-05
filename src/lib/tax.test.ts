import { describe, expect, it } from "vitest";
import {
  advanceTaxSchedule,
  computeReport,
  fyBounds,
  fyError,
  fyInText,
  fyOf,
  istDate,
  previousFy,
  rateAt,
  swapsInFy,
  taxParts,
  toEfilingCsv,
  toScheduleVdaCsv,
  type RateSeries,
  type Swap,
} from "./tax";

const USDC = { mint: "USDC", symbol: "USDC" };
const BONK = { mint: "BONK", symbol: "BONK" };
const JUP = { mint: "JUP", symbol: "JUP" };

let n = 0;
function swap(time: string, sold: [typeof USDC, number, number], bought: [typeof USDC, number, number]): Swap {
  n++;
  return {
    id: `s${n}`,
    txHash: `tx${n}`,
    time,
    wallet: "W",
    sold: { ...sold[0], amount: sold[1], usdPrice: sold[2] },
    bought: { ...bought[0], amount: bought[1], usdPrice: bought[2] },
  };
}

// Flat 1 USD = 80 INR unless a test needs FX moves.
const flat: RateSeries = [[Date.parse("2020-01-01"), 80]];

describe("financial year helpers", () => {
  it("uses Indian time for the year boundary", () => {
    const { start, end } = fyBounds("2025-26");
    expect(start.toISOString()).toBe("2025-03-31T18:30:00.000Z");
    expect(end.toISOString()).toBe("2026-03-31T18:29:59.999Z");
    expect(fyOf(new Date("2025-03-31T19:00:00Z"))).toBe("2025-26"); // 00:30 IST on 1 Apr
    expect(fyOf(new Date("2025-03-31T18:00:00Z"))).toBe("2024-25"); // 23:30 IST on 31 Mar
    expect(istDate("2025-03-31T19:00:00Z")).toBe("2025-04-01");
  });

  it("accepts only real, started years under the 30% rule", () => {
    const now = new Date("2026-12-04T06:00:00Z"); // FY 2026-27
    expect(fyError("2026-27", now)).toBeNull();
    expect(fyError("2022-23", now)).toBeNull();
    expect(fyError("2099-00", now)).toMatch(/hasn't started/); // 2099-00 is a real year shape, just in the future
    expect(fyError("2027-28", now)).toMatch(/hasn't started/);
    expect(fyError("2030-31", now)).toMatch(/hasn't started/);
    expect(fyError("2021-22", now)).toMatch(/starts with FY 2022-23/); // before s.115BBH
    expect(fyError("2026-28", now)).toMatch(/like 2025-26/); // not a financial year
    expect(fyError("2026", now)).toMatch(/like 2025-26/);
    expect(fyError("", now)).toMatch(/like 2025-26/);
    expect(fyError("2026-27", new Date("2026-03-31T18:00:00Z"))).toMatch(/hasn't started/); // 23:30 IST on 31 Mar 2026
  });

  it("reads the year from a bot message however people write it", () => {
    const W = "H4osqQzpS9NMywUemGAdytntePEtP1ZvSrsSoW1bVRRC";
    for (const [text, fy] of [
      [`${W} 2025-26`, "2025-26"],
      [`${W} 2025-2026`, "2025-26"],
      [`${W} 2025/26`, "2025-26"],
      [`${W} 2025 – 26`, "2025-26"],
      [`/tax ${W} FY25-26`, "2025-26"],
      [`/tax@vdaledger_bot ${W} fy 2025-26`, "2025-26"],
      [`${W} FY 2024-2025`, "2024-25"],
      [`${W} FY26`, "2025-26"], // the year ending March 2026
      [`${W} AY 2026-27`, "2025-26"], // assessed the year after
      [`2023-24 ${W}`, "2023-24"],
    ] as const) {
      expect(fyInText(text), text).toEqual({ fy });
    }
  });

  it("doesn't mistake an address for a year, and asks instead of guessing", () => {
    expect(fyInText("7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU")).toBeNull(); // contains "87", "97"…
    expect(fyInText("H4osqQzpS9NMywUemGAdytntePEtP1ZvSrsSoW1bVRRC")).toBeNull();
    expect(fyInText("FY25H4osqQzpS9NMywUemGAdytntePEtP1ZvSrsSoW1bVRRC")).toBeNull(); // "FY25" inside the address
    expect(fyInText("/tax")).toBeNull();
    expect(fyInText("2025-27")).toEqual({ error: "Write the financial year like 2025-26." });
    expect(fyInText("2025")).toEqual({ error: "Which financial year? Write it like 2025-26." });
  });

  it("finds the year before, and counts the swaps in a year by Indian time", () => {
    expect(previousFy("2026-27")).toBe("2025-26");
    expect(previousFy("2000-01")).toBe("1999-00");
    const swaps = [
      swap("2025-03-31T18:00:00Z", [USDC, 1, 1], [BONK, 1, 1]), // 23:30 IST on 31 Mar: FY 2024-25
      swap("2025-03-31T19:00:00Z", [USDC, 1, 1], [BONK, 1, 1]), // 00:30 IST on 1 Apr: FY 2025-26
      swap("2026-01-15T10:00:00Z", [USDC, 1, 1], [BONK, 1, 1]),
    ];
    expect(swapsInFy(swaps, "2025-26")).toBe(2);
    expect(swapsInFy(swaps, "2024-25")).toBe(1);
    expect(swapsInFy(swaps, "2026-27")).toBe(0);
  });

  it("looks up the latest rate at or before a time", () => {
    const s: RateSeries = [[100, 80], [200, 82], [300, 85]];
    expect(rateAt(s, 50)).toBe(80);
    expect(rateAt(s, 200)).toBe(82);
    expect(rateAt(s, 299)).toBe(82);
    expect(rateAt(s, 1000)).toBe(85);
  });
});

describe("computeReport", () => {
  it("taxes a gain at 30% plus 4% cess, with cost from an earlier buy", () => {
    const swaps = [
      swap("2025-01-10T10:00:00Z", [USDC, 100, 1], [BONK, 1_000_000, 0.0001]), // buy BONK for $100 (previous year)
      swap("2025-06-10T10:00:00Z", [BONK, 1_000_000, 0.0003], [USDC, 300, 1]), // sell for $300
    ];
    const r = computeReport(swaps, flat, "2025-26");
    const bonkRow = r.rows.find((x) => x.mint === "BONK")!;
    expect(bonkRow.costInr).toBe(8000);
    expect(bonkRow.considerationInr).toBe(24000);
    expect(bonkRow.incomeInr).toBe(16000);
    expect(bonkRow.acquiredOn).toBe("2025-01-10");
    expect(r.totals.incomeInr).toBe(16000);
    expect(r.totals.taxInr).toBe(4800);
    expect(r.totals.cessInr).toBe(192);
    expect(r.totals.totalTaxInr).toBe(4992);
    expect(r.swapsInYear).toBe(1);
  });

  it("matches a sale in one wallet to a purchase made in another wallet of the same person", () => {
    const buy = { ...swap("2025-01-10T10:00:00Z", [USDC, 100, 1], [BONK, 1_000_000, 0.0001]), wallet: "A" };
    const sell = { ...swap("2025-06-10T10:00:00Z", [BONK, 1_000_000, 0.0003], [USDC, 300, 1]), wallet: "B" };
    const row = computeReport([buy, sell], flat, "2025-26").rows.find((x) => x.mint === "BONK")!;
    expect(row).toMatchObject({ wallet: "B", costSource: "fifo", costInr: 8000, acquiredOn: "2025-01-10" });
  });

  it("does not let a loss reduce a gain", () => {
    const swaps = [
      swap("2025-05-01T00:00:00Z", [USDC, 100, 1], [BONK, 1000, 0.1]),
      swap("2025-05-01T00:00:01Z", [USDC, 100, 1], [JUP, 100, 1]),
      swap("2025-06-01T00:00:00Z", [BONK, 1000, 0.2], [USDC, 200, 1]), // +$100
      swap("2025-06-02T00:00:00Z", [JUP, 100, 0.5], [USDC, 50, 1]), // -$50
    ];
    // USDC bought earlier at ₹80, so spending it is neither gain nor loss.
    const r = computeReport(swaps, flat, "2025-26", [{ mint: "USDC", inrPerToken: 80 }]);
    expect(r.totals.incomeInr).toBe(8000);
    expect(r.totals.ignoredLossInr).toBe(-4000);
    expect(r.rows.find((x) => x.mint === "JUP")!.incomeInr).toBe(0);
  });

  it("matches cost first-in first-out and splits a sale across lots", () => {
    const swaps = [
      swap("2025-04-05T00:00:00Z", [USDC, 10, 1], [JUP, 10, 1]), // 10 JUP @ $1
      swap("2025-04-06T00:00:00Z", [USDC, 20, 1], [JUP, 10, 2]), // 10 JUP @ $2
      swap("2025-07-01T00:00:00Z", [JUP, 15, 3], [USDC, 45, 1]), // sell 15 @ $3
    ];
    const r = computeReport(swaps, flat, "2025-26");
    const jup = r.rows.filter((x) => x.mint === "JUP");
    expect(jup).toHaveLength(2);
    expect(jup[0]).toMatchObject({ amount: 10, acquiredOn: "2025-04-05", costInr: 800, considerationInr: 2400 });
    expect(jup[1]).toMatchObject({ amount: 5, acquiredOn: "2025-04-06", costInr: 800, considerationInr: 1200 });
  });

  it("flags tokens sold without a known cost, and uses a cost the user enters", () => {
    const swaps = [swap("2025-08-01T00:00:00Z", [BONK, 1000, 0.1], [USDC, 100, 1])];
    const r = computeReport(swaps, flat, "2025-26");
    expect(r.rows[0]).toMatchObject({ costSource: "unknown", costInr: 0, incomeInr: 8000, acquiredOn: null });
    expect(r.unknownCost).toEqual([{ mint: "BONK", symbol: "BONK", amount: 1000, considerationInr: 8000, source: "unknown" }]);
    expect(r.totals.incomeFromUnknownCostInr).toBe(8000);

    const fixed = computeReport(swaps, flat, "2025-26", [{ mint: "BONK", inrPerToken: 5, acquiredOn: "2024-11-01" }]);
    expect(fixed.rows[0]).toMatchObject({ costSource: "manual", costInr: 5000, incomeInr: 3000, acquiredOn: "2024-11-01" });
    expect(fixed.unknownCost[0].source).toBe("manual");
    expect(fixed.totals.incomeFromUnknownCostInr).toBe(0);

    // A typed purchase date after the sale can't be right for it: the cell stays blank rather than wrong.
    const late = computeReport(swaps, flat, "2025-26", [{ mint: "BONK", inrPerToken: 5, acquiredOn: "2025-09-01" }]);
    expect(late.rows[0]).toMatchObject({ costSource: "manual", costInr: 5000, acquiredOn: null });

    const est = computeReport(swaps, flat, "2025-26", [{ mint: "BONK", inrPerToken: 6, acquiredOn: "2025-05-01", kind: "estimate", note: "market price on 2025-05-01" }]);
    expect(est.rows[0]).toMatchObject({ costSource: "estimate", costInr: 6000, incomeInr: 2000, acquiredOn: "2025-05-01" });
    expect(est.totals.incomeFromEstimatedCostInr).toBe(2000);
    expect(toScheduleVdaCsv(est)).toContain("Estimated: market price on 2025-05-01");
  });

  it("taxes a stablecoin gain caused by the rupee falling", () => {
    const fx: RateSeries = [
      [Date.parse("2025-04-01"), 83],
      [Date.parse("2025-10-01"), 88],
    ];
    const swaps = [
      swap("2025-04-10T00:00:00Z", [JUP, 100, 1], [USDC, 100, 1]), // JUP cost unknown, USDC lot @ ₹83
      swap("2025-10-10T00:00:00Z", [USDC, 100, 1], [BONK, 1000, 0.1]), // USDC disposed @ ₹88
    ];
    const r = computeReport(swaps, fx, "2025-26");
    const usdc = r.rows.find((x) => x.mint === "USDC")!;
    expect(usdc.costInr).toBe(8300);
    expect(usdc.considerationInr).toBe(8800);
    expect(usdc.incomeInr).toBe(500);
  });

  it("uses the value given up when the received token has no price, and skips swaps with no price", () => {
    const swaps = [
      swap("2025-05-01T00:00:00Z", [USDC, 50, 1], [BONK, 1000, 0]),
      swap("2025-05-02T00:00:00Z", [JUP, 1, 0], [BONK, 1, 0]),
    ];
    const r = computeReport(swaps, flat, "2025-26");
    expect(r.rows.find((x) => x.mint === "USDC")!.considerationInr).toBe(4000);
    expect(r.unpriced).toHaveLength(1);
  });

  it("ignores swaps after the year ends and does not report earlier years", () => {
    const swaps = [
      swap("2024-12-01T00:00:00Z", [USDC, 10, 1], [JUP, 10, 1]),
      swap("2026-05-01T00:00:00Z", [JUP, 10, 5], [USDC, 50, 1]),
    ];
    const r = computeReport(swaps, flat, "2025-26");
    expect(r.rows).toHaveLength(0);
    expect(r.totals.totalTaxInr).toBe(0);
  });
});

describe("estimates for tokens with no purchase in the history", () => {
  const sale = (time: string, amount: number, usd: number) => swap(time, [JUP, amount, usd / amount], [USDC, usd, 1]);

  it("uses each incoming transfer as its own dated lot, first in first out", () => {
    const swaps = [sale("2025-06-01T00:00:00Z", 10, 50), sale("2025-09-01T00:00:00Z", 10, 50)];
    const r = computeReport(swaps, flat, "2025-26", [], {
      lots: [
        { mint: "JUP", time: "2025-05-01T00:00:00Z", amount: 10, inrPerToken: 300 },
        { mint: "JUP", time: "2025-08-01T00:00:00Z", amount: 10, inrPerToken: 500 },
      ],
      series: {},
      firstActivity: "2025-04-01T00:00:00Z",
    });
    const jup = r.rows.filter((x) => x.mint === "JUP");
    expect(jup.map((x) => [x.acquiredOn, x.costInr, x.costSource])).toEqual([
      ["2025-05-01", 3000, "estimate"],
      ["2025-08-01", 5000, "estimate"],
    ]);
  });

  it("never dates a purchase after its sale, and never understates the gain", () => {
    // A transfer that arrives after the sale can't be what was sold.
    const swaps = [sale("2025-06-01T00:00:00Z", 10, 50)];
    const series: RateSeries = [
      [Date.parse("2025-04-01"), 400],
      [Date.parse("2025-05-01"), 250], // lowest before the sale
      [Date.parse("2025-06-01"), 400],
      [Date.parse("2025-07-01"), 100], // after the sale: must be ignored
    ];
    const r = computeReport(swaps, flat, "2025-26", [], {
      lots: [{ mint: "JUP", time: "2025-08-01T00:00:00Z", amount: 10, inrPerToken: 1 }],
      series: { JUP: series },
      firstActivity: "2025-04-01T00:00:00Z",
    });
    const row = r.rows.find((x) => x.mint === "JUP")!;
    expect(row.acquiredOn).toBe("2025-05-01");
    expect(row.acquiredOn! <= row.transferredOn).toBe(true);
    expect(row.costInr).toBe(2500);
    expect(row.costSource).toBe("estimate");
  });

  it("lets a price the user types replace every estimate for that token", () => {
    const swaps = [sale("2025-06-01T00:00:00Z", 10, 50)];
    const r = computeReport(swaps, flat, "2025-26", [{ mint: "JUP", inrPerToken: 1, kind: "user" }], {
      lots: [{ mint: "JUP", time: "2025-05-01T00:00:00Z", amount: 10, inrPerToken: 300 }],
      series: { JUP: [[Date.parse("2025-04-01"), 200]] },
      firstActivity: "2025-04-01T00:00:00Z",
    });
    expect(r.rows.find((x) => x.mint === "JUP")).toMatchObject({ costSource: "manual", costInr: 10 });
  });
});

describe("outputs", () => {
  it("writes Schedule VDA CSV rows and advance-tax instalments", () => {
    const swaps = [swap("2025-08-01T00:00:00Z", [BONK, 1000, 0.1], [USDC, 100, 1])];
    const csv = toScheduleVdaCsv(computeReport(swaps, flat, "2025-26"));
    const lines = csv.split("\n");
    expect(lines[0]).toContain("Date of acquisition");
    expect(lines[1].startsWith("1,Unknown,2025-08-01,Capital Gain,0.00,8000.00,8000.00,BONK")).toBe(true);
    // Coingecko's attribution guide: an approved line, linked, with the data.
    expect(lines.at(-1)).toBe("Powered by Coingecko API (https://www.coingecko.com/en/api?utm_source=vda-ledger&utm_medium=referral)");

    const efile = toEfilingCsv(computeReport(swaps, flat, "2025-26", [{ mint: "BONK", inrPerToken: 5.4, acquiredOn: "2024-11-01" }])).split("\n");
    expect(efile[0].split('","')).toHaveLength(7);
    expect(efile[1]).toBe("1,01/11/2024,01/08/2025,Capital Gain,5400,8000,2600");
    expect(efile[2]).toBe(",,,,,Total,2600");
    expect(efile).toHaveLength(3); // the ITR file keeps the form's layout: nothing after the total
    const unknownDate = toEfilingCsv(computeReport(swaps, flat, "2025-26")).split("\n")[1];
    expect(unknownDate.startsWith("1,,01/08/2025")).toBe(true);

    // Someone whose trading is a business can report it under that head; both files say the same.
    const report = computeReport(swaps, flat, "2025-26");
    expect(toEfilingCsv(report, "Business Income").split("\n")[1]).toBe("1,,01/08/2025,Business Income,0,8000,8000");
    expect(toScheduleVdaCsv(report, "Business Income").split("\n")[1]).toContain(",Business Income,");

    const sched = advanceTaxSchedule("2026-27", 10000);
    expect(sched.map((s) => s.due)).toEqual(["2026-06-15", "2026-09-15", "2026-12-15", "2027-03-15"]);
    expect(sched[2].cumulativeInr).toBe(7500);
  });

  it("splits the tax into certain, estimated and ₹0-cost parts that add up to the headline", () => {
    const totals = (totalTaxInr: number, unknown: number, estimated: number) => ({
      considerationInr: 0,
      costInr: 0,
      incomeInr: 0,
      incomeFromUnknownCostInr: unknown,
      incomeFromEstimatedCostInr: estimated,
      ignoredLossInr: 0,
      incomePerSaleInr: 0,
      taxInr: 0,
      cessInr: 0,
      totalTaxInr,
    });
    // Rounded on their own, ₹9.00 + ₹0.60 + ₹0.60 of a ₹10.20 tax show as ₹9 + ₹1 + ₹1 = ₹11 under a ₹10 headline.
    expect(taxParts(totals(10.2, 0.6 / 0.312, 0.6 / 0.312))).toEqual({ total: 10, certain: 8, estimated: 1, zeroCost: 1 });
    for (let i = 1; i < 400; i++) {
      const income = i * 137.37;
      const unknown = (income * (i % 7)) / 10;
      const estimated = (income * (i % 4)) / 10;
      const p = taxParts(totals(Math.round(income * 31.2) / 100, unknown, estimated));
      expect(p.certain + p.estimated + p.zeroCost).toBe(p.total);
      expect(Math.min(p.certain, p.estimated, p.zeroCost)).toBeGreaterThanOrEqual(0);
      expect(Math.abs(p.zeroCost - unknown * 0.312)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(p.estimated - estimated * 0.312)).toBeLessThanOrEqual(1);
    }
  });
});
