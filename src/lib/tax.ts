// India VDA tax engine (s.115BBH). No network calls, so it can run in the browser and
// recalculate as soon as someone types a purchase price.
//
// - a swap is a transfer of the token given up; consideration = INR value of what came back
// - only cost of acquisition is deductible, matched FIFO per token
// - losses are reported as nil and never offset anything
// - tax = 30% of total income + 4% cess (no surcharge)

import { CREDIT_TEXT, CREDIT_URL } from "./credit";

export interface SwapLeg {
  mint: string;
  symbol: string;
  amount: number;
  /** USD price per token at execution, from Coingecko. 0 or NaN if unknown. */
  usdPrice: number;
}

/**
 * anomalous: Coingecko flagged an unusual price. repriced: the two sides disagreed and we used the reliable one.
 * onchain: the feed's legs looked broken, so what moved was read from the Solana transaction itself.
 */
export type SwapFlag = "anomalous" | "repriced" | "onchain";

export interface Swap {
  id: string;
  txHash: string;
  /** ISO timestamp (UTC) */
  time: string;
  wallet: string;
  dex?: string;
  sold: SwapLeg;
  bought: SwapLeg;
  /** Market value of the swap in USD, when the data layer has already decided it. */
  valueUsd?: number;
  flags?: SwapFlag[];
}

/** USD to INR rate series: [unix ms, rate], sorted by time. */
export type RateSeries = [number, number][];

/** Cost the user knows for tokens bought outside the fetched history (e.g. on an exchange). */
export interface ManualCost {
  mint: string;
  /** INR paid per token */
  inrPerToken: number;
  /** ISO date the tokens were acquired, if known */
  acquiredOn?: string;
  /** "user": typed by the user. "estimate": market price on arrival, filled in for them. */
  kind?: "user" | "estimate";
  /** for estimates: how it was worked out, e.g. "market price on 2025-08-24, when it arrived" */
  note?: string;
}

export interface VdaRow {
  swapId: string;
  txHash: string;
  wallet: string;
  mint: string;
  symbol: string;
  amount: number;
  /** ISO date of acquisition, or null if the cost is unknown */
  acquiredOn: string | null;
  transferredOn: string;
  costInr: number;
  considerationInr: number;
  /** consideration - cost, may be negative */
  gainInr: number;
  /** what goes in Schedule VDA: max(0, gain) */
  incomeInr: number;
  costSource: "fifo" | "manual" | "estimate" | "unknown";
  /** for estimated costs: how the estimate was made */
  costNote?: string;
  flags?: SwapFlag[];
}

export interface TokenSummary {
  mint: string;
  symbol: string;
  disposals: number;
  considerationInr: number;
  costInr: number;
  incomeInr: number;
  lossInr: number;
  unknownCostAmount: number;
}

export interface TaxReport {
  fy: string;
  fyStart: string;
  fyEnd: string;
  rows: VdaRow[];
  tokens: TokenSummary[];
  swapsInYear: number;
  totals: {
    considerationInr: number;
    costInr: number;
    incomeInr: number;
    /** part of incomeInr from sales whose purchase cost is unknown (counted at ₹0) */
    incomeFromUnknownCostInr: number;
    /** part of incomeInr from sales whose purchase cost is an estimate */
    incomeFromEstimatedCostInr: number;
    /** losses that Indian law does not let you use */
    ignoredLossInr: number;
    /**
     * Taxable income if a sale matched to several purchase lots were one transfer (its lots netted, a loss nil per sale)
     * instead of one line per lot. An open question for a CA; incomeInr, the per-lot reading, is the cautious one.
     */
    incomePerSaleInr: number;
    taxInr: number;
    cessInr: number;
    totalTaxInr: number;
  };
  /** Tokens sold without a purchase in the swap history, biggest first, and where their cost came from. */
  unknownCost: { mint: string; symbol: string; amount: number; considerationInr: number; source: "unknown" | "estimate" | "manual" }[];
  /** swaps skipped because no price was available for either side */
  unpriced: Swap[];
  /** Purchases not yet sold at the end of the swap history, oldest first per token: what a sale today would be matched against. */
  openLots: OpenLot[];
}

export interface OpenLot {
  mint: string;
  symbol: string;
  amount: number;
  inrPerToken: number;
  acquiredOn: string;
  source: "fifo" | "estimate";
}

export const TAX_RATE = 0.3;
export const CESS_RATE = 0.04;
const IST_OFFSET_MS = 5.5 * 3600 * 1000;
const EPS = 1e-12;
/** About 4.5 units in the last place of a double: the most a subtraction of token amounts leaves behind as rounding. */
const ULPS = 1e-15;

/** "2025-26" -> IST bounds as UTC ISO strings. FY runs 1 Apr to 31 Mar, Indian time. */
export function fyBounds(fy: string): { start: Date; end: Date } {
  const m = /^(\d{4})-(\d{2})$/.exec(fy);
  if (!m) throw new Error(`Bad financial year: ${fy}`);
  const y = Number(m[1]);
  const start = new Date(Date.UTC(y, 3, 1) - IST_OFFSET_MS);
  const end = new Date(Date.UTC(y + 1, 3, 1) - IST_OFFSET_MS - 1);
  return { start, end };
}

/** Financial year label for a date, e.g. 2026-12-02 -> "2026-27". */
export function fyOf(d: Date): string {
  const ist = new Date(d.getTime() + IST_OFFSET_MS);
  const y = ist.getUTCMonth() >= 3 ? ist.getUTCFullYear() : ist.getUTCFullYear() - 1;
  return `${y}-${String((y + 1) % 100).padStart(2, "0")}`;
}

/** The first year the 30% rule (s.115BBH, from 1 April 2022) applies to. */
export const FIRST_VDA_FY = "2022-23";

/** Why a financial year can't be reported on, in words for the user; null if it can. */
export function fyError(fy: string, now = new Date()): string | null {
  const m = /^(\d{4})-(\d{2})$/.exec(fy);
  if (!m || Number(m[2]) !== (Number(m[1]) + 1) % 100) return "Pick a financial year like 2025-26.";
  if (fy > fyOf(now)) return `Financial year ${fy} hasn't started yet.`;
  if (fy < FIRST_VDA_FY) return `India's 30% crypto tax starts with FY ${FIRST_VDA_FY}. Pick that year or a later one.`;
  return null;
}

/**
 * A report can be frozen "as of" a moment (the blink's record carries it, so the website rebuilds that exact file).
 * The moment must be an exact ISO time inside the (valid) year and not in the future; null if it's fine.
 */
export function asOfError(asOf: string, fy: string, now = new Date()): string | null {
  const t = Date.parse(asOf);
  const ok = !Number.isNaN(t) && new Date(t).toISOString() === asOf && t >= fyBounds(fy).start.getTime() && t <= now.getTime() + 5 * 60_000;
  return ok ? null : `This link's record time isn't inside FY ${fy}.`;
}

const WRITE_IT_LIKE = "Write the financial year like 2025-26.";

/**
 * The financial year written in a message (the Telegram bot's input), as "2025-26". Reads "2025-26",
 * "2025-2026", "2025/26", "FY25-26", "FY 2025-26", "FY26" (the year ending March 2026) and "AY 2026-27"
 * (an assessment year is the year after the financial year it assesses). Wallet addresses in the text
 * are ignored. Null if no year is mentioned; `error` if one is but can't be read as a financial year.
 */
export function fyInText(text: string): { fy: string } | { error: string } | null {
  const t = text.replace(/[1-9A-HJ-NP-Za-km-z]{32,}/g, " ").replace(/[–—]/g, "-");
  const fyFrom = (start: number) => ({ fy: `${start}-${String((start + 1) % 100).padStart(2, "0")}` });
  const full = (y: string) => (y.length === 2 ? 2000 + Number(y) : Number(y));

  const pair = /(?<![\w-])(FY|AY)?\s*(\d{4}|\d{2})\s*[-/]\s*(\d{4}|\d{2})(?![\w-])/i.exec(t);
  if (pair) {
    const first = full(pair[2]);
    if (Number(pair[3]) % 100 !== (first + 1) % 100) return { error: WRITE_IT_LIKE };
    return fyFrom(pair[1]?.toUpperCase() === "AY" ? first - 1 : first);
  }
  const single = /(?<![\w-])(FY|AY)\s*(\d{4}|\d{2})(?![\w-])/i.exec(t);
  if (single) {
    const ends = full(single[2]); // "FY26": the year ending in March 2026
    return fyFrom(single[1].toUpperCase() === "AY" ? ends - 2 : ends - 1);
  }
  if (/(?<![\w-])\d{4}(?![\w-])/.test(t)) return { error: "Which financial year? Write it like 2025-26." };
  return null;
}

/** The financial year before `fy`: "2026-27" -> "2025-26". */
export function previousFy(fy: string): string {
  const y = Number(fy.slice(0, 4));
  return `${y - 1}-${String(y % 100).padStart(2, "0")}`;
}

/** How many of `swaps` happened in financial year `fy` (Indian time). */
export function swapsInFy(swaps: Swap[], fy: string): number {
  const { start, end } = fyBounds(fy);
  return swaps.filter((s) => {
    const t = Date.parse(s.time);
    return t >= start.getTime() && t <= end.getTime();
  }).length;
}

/** Calendar date in India for a timestamp: YYYY-MM-DD. */
export function istDate(iso: string): string {
  return new Date(new Date(iso).getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** Latest rate at or before t; falls back to the first point if t is earlier than the series. */
export function rateAt(series: RateSeries, t: number): number {
  if (!series.length) throw new Error("No USD/INR rates available");
  let lo = 0;
  let hi = series.length - 1;
  if (t <= series[0][0]) return series[0][1];
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (series[mid][0] <= t) lo = mid;
    else hi = mid - 1;
  }
  return series[lo][1];
}

function legUsd(leg: SwapLeg): number {
  const v = leg.amount * leg.usdPrice;
  return Number.isFinite(v) && v > 0 ? v : 0;
}

/** Market value in USD of a swap: as decided upstream, else the value received, else the value given up. */
export function swapUsdValue(s: Swap): number {
  if (s.valueUsd !== undefined && Number.isFinite(s.valueUsd) && s.valueUsd > 0) return s.valueUsd;
  return legUsd(s.bought) || legUsd(s.sold);
}

interface Lot {
  amount: number;
  inrPerToken: number;
  acquiredOn: string;
  source: "fifo" | "estimate";
  note?: string;
  /** exact ₹ of this lot's cost used so far, and the whole rupees already put on lines for it */
  usedExact?: number;
  usedWhole?: number;
}

/** Whole rupees of a lot's cost for `take` more tokens, rounded cumulatively so a lot spent in full puts exactly its cost on the lines. */
function takeCost(lot: Lot, take: number): number {
  lot.usedExact = (lot.usedExact ?? 0) + take * lot.inrPerToken;
  const whole = Math.round(lot.usedExact) - (lot.usedWhole ?? 0);
  lot.usedWhole = (lot.usedWhole ?? 0) + whole;
  return whole;
}

/** Splits a whole-rupee total in proportion to the weights, in whole rupees that sum to it exactly (largest remainder, earlier first on a tie). */
export function apportion(total: number, weights: number[]): number[] {
  const sum = weights.reduce((s, w) => s + w, 0);
  if (!(sum > 0) || !(total > 0)) return weights.map(() => 0);
  const raw = weights.map((w) => (total * w) / sum);
  const out = raw.map((r) => Math.floor(r));
  let left = total - out.reduce((s, x) => s + x, 0);
  const fraction = (i: number) => raw[i] - Math.floor(raw[i]);
  for (const i of raw.map((_, i) => i).sort((a, b) => fraction(b) - fraction(a))) {
    if (left <= 0) break;
    out[i]++;
    left--;
  }
  return out;
}

/** A token that arrived by transfer, priced at the market in its arrival hour or, failing that, its arrival day. Becomes a FIFO lot. */
export interface ExternalLot {
  mint: string;
  /** ISO timestamp of the transfer */
  time: string;
  amount: number;
  inrPerToken: number;
  /** priced from the hourly candle of the hour it arrived (R1-13), not the day's close */
  hourly?: boolean;
}

// For tokens with no purchase in the swap history.
// `lots`: transfers in, priced on the day they arrived.
// `series`: daily INR prices, used for whatever is still unmatched (native SOL has no transfer
// record). That remainder is costed at the lowest price between first activity and the sale (the
// most cautious price in the visible history; a purchase before it could have cost less), and the
// date can't be after the sale.
export interface Estimates {
  lots: ExternalLot[];
  series: Record<string, RateSeries>;
  /**
   * Daily INR lows (each onchain candle's low) for the remainder's cost (R1-13). Listed coins (SOL, USDC, USDT) have
   * none, as their series is one daily price, so `series` is used for them.
   */
  lows?: Record<string, RateSeries>;
  /** ISO timestamp of the wallet's first known activity */
  firstActivity: string;
}

/** The series the remainder's cost comes from: the daily lows where the candles give them, else the daily prices. */
function remainderSeries(estimates: Estimates | undefined, mint: string): { series: RateSeries; lows: boolean } | null {
  const lows = estimates?.lows?.[mint];
  if (lows?.length) return { series: lows, lows: true };
  const series = estimates?.series[mint];
  return series?.length ? { series, lows: false } : null;
}

const round2 = (x: number) => Math.round(x * 100) / 100;

/** Lowest point of a series between two times (inclusive), or the price at `to` if none fall inside. */
function lowestBetween(series: RateSeries, from: number, to: number): [number, number] | null {
  let best: [number, number] | null = null;
  for (const p of series) {
    if (p[0] < from || p[0] > to) continue;
    if (!best || p[1] < best[1]) best = p;
  }
  if (best) return best;
  return series.length ? [to, rateAt(series, to)] : null; // no daily point inside: the price on the sale day
}

/**
 * ₹ per token for a token with no purchase in the history, if it were sold at `atMs`: the same rule computeReport
 * applies to such a sale (a price the user typed, else with estimates the lowest market price between the wallet's
 * first activity and then). Null when there's nothing to go on, so it counts at ₹0, the strictest reading.
 */
export function untracedCostAt(mint: string, manualCosts: ManualCost[], estimates: Estimates | undefined, atMs: number): number | null {
  const m = manualCosts.find((c) => c.mint === mint);
  if (m) return m.inrPerToken;
  const r = remainderSeries(estimates, mint);
  if (!estimates || !r) return null;
  const low = lowestBetween(r.series, Math.min(Date.parse(estimates.firstActivity), atMs), atMs);
  return low ? low[1] : null;
}

export function computeReport(
  swaps: Swap[],
  rates: RateSeries,
  fy: string,
  manualCosts: ManualCost[] = [],
  estimates?: Estimates,
): TaxReport {
  const { start, end } = fyBounds(fy);
  const manual = new Map(manualCosts.map((m) => [m.mint, m]));
  const lots = new Map<string, Lot[]>();
  const rows: VdaRow[] = [];
  const unpriced: Swap[] = [];
  const unknown = new Map<string, TaxReport["unknownCost"][number]>();
  const ordered = [...swaps].sort((a, b) => a.time.localeCompare(b.time) || a.id.localeCompare(b.id));
  let swapsInYear = 0;
  // A price the user typed replaces every estimate for that token.
  const external = (estimates?.lots ?? []).filter((l) => !manual.has(l.mint) && l.amount > 0 && l.inrPerToken > 0).sort((a, b) => a.time.localeCompare(b.time));
  let nextExternal = 0;
  const firstActivityMs = estimates ? Date.parse(estimates.firstActivity) : 0;

  for (const s of ordered) {
    const t = new Date(s.time);
    if (t > end) break;
    const inYear = t >= start;
    // Tokens that arrived by transfer before this swap join the FIFO queue in time order.
    while (nextExternal < external.length && external[nextExternal].time <= s.time) {
      const e = external[nextExternal++];
      const day = istDate(e.time);
      const q = lots.get(e.mint) ?? [];
      q.push({ amount: e.amount, inrPerToken: e.inrPerToken, acquiredOn: day, source: "estimate", note: e.hourly ? `market price on ${day} in the hour it arrived in the wallet` : `market price on ${day}, when it arrived in the wallet` });
      lots.set(e.mint, q);
    }
    const usd = swapUsdValue(s);
    // What's left of a lot or a sale below this is floating-point rounding, not tokens (R1-14): a few units in the last
    // place of the sale's amount, so a sale of millions doesn't leave a 1e-10 crumb of a lot to become a line of its own on
    // the next sale, while a token's smallest real unit (1e-6 of a 6-decimal token, even on a sale of millions) still counts.
    const tol = Math.max(EPS, ULPS * s.sold.amount);
    if (!usd) {
      // No value to report, but the tokens still left the wallet: their purchases are used up, oldest first, so a
      // later sale isn't matched to them. What came back has no price, so it gets no purchase lot.
      if (inYear) unpriced.push(s);
      const queue = lots.get(s.sold.mint) ?? [];
      let left = s.sold.amount;
      while (left > tol && queue.length) {
        const take = Math.min(queue[0].amount, left);
        takeCost(queue[0], take);
        queue[0].amount -= take;
        left -= take;
        if (queue[0].amount <= Math.max(tol, EPS * Math.max(1, take))) queue.shift();
      }
      continue;
    }
    const valueInr = usd * rateAt(rates, t.getTime());
    if (inYear) swapsInYear++;
    const when = istDate(s.time);

    // 1. Dispose of the sold token, matching cost FIFO.
    let remaining = s.sold.amount;
    const queue = lots.get(s.sold.mint) ?? [];
    const pieces: { amount: number; cost: number; acquiredOn: string | null; source: VdaRow["costSource"]; note?: string }[] = [];
    while (remaining > tol && queue.length) {
      const lot = queue[0];
      const take = Math.min(lot.amount, remaining);
      pieces.push({ amount: take, cost: takeCost(lot, take), acquiredOn: lot.acquiredOn, source: lot.source, note: lot.note });
      lot.amount -= take;
      remaining -= take;
      if (lot.amount <= Math.max(tol, EPS * Math.max(1, take))) queue.shift();
    }
    if (remaining > EPS * Math.max(1, s.sold.amount)) {
      const m = manual.get(s.sold.mint);
      const r = m ? null : remainderSeries(estimates, s.sold.mint);
      const low = r ? lowestBetween(r.series, Math.min(firstActivityMs, t.getTime()), t.getTime()) : null;
      if (m) {
        pieces.push({
          amount: remaining,
          cost: Math.round(remaining * m.inrPerToken),
          // A typed purchase date after this sale can't be what was sold here: leave it blank instead.
          acquiredOn: m.acquiredOn && m.acquiredOn <= when ? m.acquiredOn : null,
          source: m.kind === "estimate" ? "estimate" : "manual",
          note: m.note,
        });
      } else if (low && r) {
        const day = istDate(new Date(low[0]).toISOString());
        pieces.push({
          amount: remaining,
          cost: Math.round(remaining * low[1]),
          acquiredOn: day,
          source: "estimate",
          note: r.lows
            ? `lowest price between the wallet's first activity and this sale (the low of ${day}), the most cautious price in the history we can see`
            : `lowest daily price between the wallet's first activity and this sale (${day}), the most cautious daily price in the history we can see`,
        });
      } else {
        pieces.push({ amount: remaining, cost: 0, acquiredOn: null, source: "unknown" });
      }
    }
    lots.set(s.sold.mint, queue);
    // Whole rupees per line, as the ITR form takes them, so the screen and the file always agree. The sale's
    // rounded value is split across its lines so they add up to it exactly, however the sale is split.
    const considerations = apportion(Math.round(valueInr), pieces.map((p) => p.amount));
    // Remember every token whose cost didn't come from a swap, so the user can check or overwrite it.
    if (inYear) {
      pieces.forEach((p, i) => {
        if (p.source === "fifo") return;
        const u = unknown.get(s.sold.mint) ?? { mint: s.sold.mint, symbol: s.sold.symbol, amount: 0, considerationInr: 0, source: p.source };
        u.amount += p.amount;
        u.considerationInr += considerations[i]; // the same rupees as the rows, so the totals agree
        if (p.source === "unknown" || (p.source === "manual" && u.source === "estimate")) u.source = p.source;
        unknown.set(s.sold.mint, u);
      });
    }

    if (inYear) {
      for (const [i, p] of pieces.entries()) {
        const consideration = considerations[i];
        const gain = consideration - p.cost;
        rows.push({
          swapId: s.id,
          txHash: s.txHash,
          wallet: s.wallet,
          mint: s.sold.mint,
          symbol: s.sold.symbol,
          amount: p.amount,
          acquiredOn: p.acquiredOn,
          transferredOn: when,
          costInr: round2(p.cost),
          considerationInr: round2(consideration),
          gainInr: round2(gain),
          incomeInr: round2(Math.max(0, gain)),
          costSource: p.source,
          costNote: p.note,
          flags: s.flags,
        });
      }
    }

    // 2. Acquire the bought token at its market value.
    if (s.bought.amount > EPS) {
      const q = lots.get(s.bought.mint) ?? [];
      q.push({ amount: s.bought.amount, inrPerToken: valueInr / s.bought.amount, acquiredOn: when, source: "fifo" });
      lots.set(s.bought.mint, q);
    }
  }

  const byToken = new Map<string, TokenSummary>();
  for (const r of rows) {
    const t =
      byToken.get(r.mint) ??
      { mint: r.mint, symbol: r.symbol, disposals: 0, considerationInr: 0, costInr: 0, incomeInr: 0, lossInr: 0, unknownCostAmount: 0 };
    t.disposals++;
    t.considerationInr += r.considerationInr;
    t.costInr += r.costInr;
    t.incomeInr += r.incomeInr;
    t.lossInr += Math.min(0, r.gainInr);
    if (r.costSource === "unknown") t.unknownCostAmount += r.amount;
    byToken.set(r.mint, t);
  }
  const tokens = [...byToken.values()]
    .map((t) => ({ ...t, considerationInr: round2(t.considerationInr), costInr: round2(t.costInr), incomeInr: round2(t.incomeInr), lossInr: round2(t.lossInr) }))
    .sort((a, b) => b.incomeInr - a.incomeInr);

  // Transfers in after the last swap still count as holdings.
  for (const e of external.slice(nextExternal)) {
    if (new Date(e.time) > end) break;
    const day = istDate(e.time);
    const q = lots.get(e.mint) ?? [];
    q.push({ amount: e.amount, inrPerToken: e.inrPerToken, acquiredOn: day, source: "estimate" });
    lots.set(e.mint, q);
  }
  const symbols = new Map<string, string>();
  for (const s of ordered) {
    symbols.set(s.sold.mint, s.sold.symbol);
    symbols.set(s.bought.mint, s.bought.symbol);
  }
  const openLots: OpenLot[] = [];
  for (const [mint, q] of lots) {
    for (const l of q) {
      if (l.amount > EPS) openLots.push({ mint, symbol: symbols.get(mint) ?? `${mint.slice(0, 4)}…`, amount: l.amount, inrPerToken: l.inrPerToken, acquiredOn: l.acquiredOn, source: l.source });
    }
  }

  const sum = (f: (r: VdaRow) => number) => round2(rows.reduce((a, r) => a + f(r), 0));
  // Each sale's lines netted: the per-sale reading (see incomePerSaleInr).
  const perSale = new Map<string, number>();
  for (const r of rows) perSale.set(r.swapId, (perSale.get(r.swapId) ?? 0) + r.gainInr);
  const incomeInr = sum((r) => r.incomeInr);
  const taxInr = round2(incomeInr * TAX_RATE);
  const cessInr = round2(taxInr * CESS_RATE);

  return {
    fy,
    fyStart: start.toISOString(),
    fyEnd: end.toISOString(),
    rows,
    tokens,
    swapsInYear,
    totals: {
      considerationInr: sum((r) => r.considerationInr),
      costInr: sum((r) => r.costInr),
      incomeInr,
      incomeFromUnknownCostInr: sum((r) => (r.costSource === "unknown" ? r.incomeInr : 0)),
      incomeFromEstimatedCostInr: sum((r) => (r.costSource === "estimate" ? r.incomeInr : 0)),
      ignoredLossInr: sum((r) => Math.min(0, r.gainInr)),
      incomePerSaleInr: round2([...perSale.values()].reduce((a, g) => a + Math.max(0, g), 0)),
      taxInr,
      cessInr,
      totalTaxInr: round2(taxInr + cessInr),
    },
    unknownCost: [...unknown.values()]
      .map((u) => ({ ...u, considerationInr: round2(u.considerationInr) }))
      .sort((a, b) => b.considerationInr - a.considerationInr),
    unpriced,
    openLots,
  };
}

/** Which tokens need market estimates (sold with no purchase in the history, biggest first), and the first swap's time. Null if none. */
export function estimateInputs(swaps: Swap[], rates: RateSeries, fy: string): { mints: string[]; first: string } | null {
  const mints = computeReport(swaps, rates, fy).unknownCost.map((u) => u.mint).slice(0, 40);
  if (!mints.length || !swaps.length) return null;
  return { mints, first: swaps.reduce((m, s) => (s.time < m ? s.time : m), swaps[0].time) };
}

/** A transfer inside a swap transaction is the swap itself, already counted: keep only real arrivals. */
export function withoutSwapTransfers<T extends ExternalLot & { txHash: string }>(lots: T[], swaps: Swap[]): T[] {
  const swapTxs = new Set(swaps.map((s) => s.txHash));
  return lots.filter((l) => !swapTxs.has(l.txHash));
}

/** Advance tax is due once the year's tax is at least this (s.208). */
export const ADVANCE_TAX_FROM_INR = 10_000;

/**
 * The next advance-tax instalment still to come for the year running at `now`, by the date in India: null for a
 * past year, under ₹10,000 of tax, or after 15 March.
 */
export function nextAdvanceTax(fy: string, totalTaxInr: number, now = new Date()) {
  if (fyOf(now) !== fy || totalTaxInr < ADVANCE_TAX_FROM_INR) return null;
  const today = istDate(now.toISOString());
  return advanceTaxSchedule(fy, totalTaxInr).find((i) => i.due >= today) ?? null;
}

/** The tax on the per-sale reading (incomePerSaleInr): 30% plus the 4% cess, rounded as the headline is. */
export function perSaleTaxInr(t: { incomePerSaleInr: number }): number {
  const tax = round2(t.incomePerSaleInr * TAX_RATE);
  return round2(tax + round2(tax * CESS_RATE));
}

/** Whole rupees still to pay by an instalment's date, after what's already been paid; never below 0. */
export function advanceTaxLeft(next: { cumulativeInr: number }, paidInr: number): number {
  return Math.max(0, Math.round(next.cumulativeInr - Math.max(0, paidInr || 0)));
}

/** Total income over ₹50 lakh carries a surcharge on the tax (not worked out here). Crypto gains alone at that level: say so. */
export const SURCHARGE_FROM_INR = 5_000_000;
export const surchargeMayApply = (incomeInr: number) => incomeInr >= SURCHARGE_FROM_INR;

/** Advance tax instalments for the current year: cumulative share due by each date. */
export function advanceTaxSchedule(fy: string, totalTaxInr: number) {
  const y = Number(fy.slice(0, 4));
  return [
    { due: `${y}-06-15`, share: 0.15 },
    { due: `${y}-09-15`, share: 0.45 },
    { due: `${y}-12-15`, share: 0.75 },
    { due: `${y + 1}-03-15`, share: 1 },
  ].map((i) => ({ ...i, cumulativeInr: round2(totalTaxInr * i.share) }));
}

/**
 * The year's tax split the way the answer shows it, in whole rupees that add up exactly to the
 * rounded total (each part rounded on its own could be ₹1 off): the part from tokens counted at
 * ₹0 cost, the part from estimated purchase prices, and the rest, which is certain.
 */
export function taxParts(t: TaxReport["totals"]): { total: number; certain: number; estimated: number; zeroCost: number } {
  const total = Math.round(t.totalTaxInr);
  const perRupee = TAX_RATE * (1 + CESS_RATE);
  const zeroCost = Math.min(total, Math.round(t.incomeFromUnknownCostInr * perRupee));
  const estimated = Math.min(total - zeroCost, Math.round(t.incomeFromEstimatedCostInr * perRupee));
  return { total, certain: total - zeroCost - estimated, estimated, zeroCost };
}

/** 2025-06-01 -> 01/06/2025, the date format of the ITR utility. */
const ddmmyyyy = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

/**
 * Schedule VDA's "Head under which income to be taxed". Most people report crypto as capital gains;
 * someone whose trading is a business may report it as business income. The 30% is the same.
 */
export type IncomeHead = "Capital Gain" | "Business Income";

// Schedule VDA in the ITR form's layout: seven columns, DD/MM/YYYY, whole rupees, 0 for a loss.
// An unknown acquisition date is left blank on purpose so nobody files a made-up one.
export function toEfilingCsv(report: TaxReport, incomeHead: IncomeHead = "Capital Gain"): string {
  const head = [
    "Sl. No.",
    "Date of Acquisition",
    "Date of Transfer",
    "Head under which income to be taxed (Business Income/Capital Gain)",
    "Cost of Acquisition",
    "Consideration Received",
    "Income from transfer of VDA (enter nil in case of loss)",
  ];
  const lines = report.rows.map((r, i) => {
    const cost = Math.round(r.costInr);
    const consideration = Math.round(r.considerationInr);
    return [i + 1, r.acquiredOn ? ddmmyyyy(r.acquiredOn) : "", ddmmyyyy(r.transferredOn), incomeHead, cost, consideration, Math.max(0, consideration - cost)].join(",");
  });
  const total = report.rows.reduce((a, r) => a + Math.max(0, Math.round(r.considerationInr) - Math.round(r.costInr)), 0);
  return [head.map((h) => `"${h}"`).join(","), ...lines, `,,,,,Total,${total}`].join("\n");
}

/** Schedule VDA rows as CSV, one line per disposal (split by purchase lot). */
export function toScheduleVdaCsv(report: TaxReport, incomeHead: IncomeHead = "Capital Gain"): string {
  const head = [
    "Sl No",
    "Date of acquisition",
    "Date of transfer",
    "Head under which income to be taxed",
    "Cost of acquisition (INR)",
    "Consideration received (INR)",
    "Income from transfer of VDA (INR)",
    "Token",
    "Token address",
    "Amount",
    "Cost basis",
    "Transaction",
  ];
  const esc = (v: string | number) => {
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = report.rows.map((r, i) =>
    [
      i + 1,
      r.acquiredOn ?? "Unknown",
      r.transferredOn,
      incomeHead,
      r.costInr.toFixed(2),
      r.considerationInr.toFixed(2),
      r.incomeInr.toFixed(2),
      r.symbol,
      r.mint,
      r.amount,
      r.costSource === "fifo"
        ? "FIFO from wallet history"
        : r.costSource === "manual"
          ? "Entered by user"
          : r.costSource === "estimate"
            ? `Estimated: ${r.costNote ?? "market price on arrival"}`
            : "Unknown (counted as 0)",
      `https://solscan.io/tx/${r.txHash}`,
    ]
      .map(esc)
      .join(","),
  );
  return [head.join(","), ...lines, "", `${CREDIT_TEXT} (${CREDIT_URL})`].join("\n");
}
