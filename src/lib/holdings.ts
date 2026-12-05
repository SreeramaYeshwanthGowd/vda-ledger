import { inr } from "./format";
import { apportion, CESS_RATE, TAX_RATE, type OpenLot } from "./tax";

// "If you sold everything you hold today": each token the wallets hold now, valued at today's
// price, and matched first-in-first-out against the purchases not yet sold, exactly as a real sale
// would be. Pure, so the browser can recompute it whenever the report changes.

/** What the wallets hold right now, from Solana. */
export interface Balance {
  mint: string;
  amount: number;
}

/** Live prices, as GET /api/holdings returns them. */
export interface HoldingsData {
  balances: Balance[];
  /** USD per token, from Coingecko's onchain prices; tokens with no price are left out */
  usdPrices: Record<string, number>;
  /** when the prices were read (ISO) */
  pricedAt: string;
  /** held tokens that were looked up and have no market price */
  unpricedCount: number;
  /** held tokens not looked up at all: past the 150 that get priced */
  overCapCount?: number;
  /** symbols for priced tokens */
  symbols: Record<string, string>;
  /** USD held in each priced token's pools (Coingecko total_reserve_in_usd), where known */
  reserveUsd: Record<string, number>;
}

export interface HoldingValue {
  mint: string;
  symbol: string;
  amount: number;
  valueInr: number;
  costInr: number;
  /** taxable gain if sold today: gains on each purchase lot, losses ignored */
  incomeInr: number;
  /** part of `amount` with no purchase we can see, counted at ₹0 */
  unknownCostAmount: number;
  /** part of `amount` with no purchase we can see, costed as the report costs such a sale (typed price or estimate) */
  estimatedAmount: number;
}

/** One line of the list under the totals. The lines add up exactly to the totals, tax included. */
export interface SoldTodayLine {
  /** the token's symbol; null for the line that gathers every holding not listed on its own */
  symbol: string | null;
  /** the token's address; null on the "other" line */
  mint: string | null;
  /** how many holdings the line stands for (1 for a token) */
  count: number;
  /** true when every holding on an "other" line is worth under DUST_INR */
  allSmall: boolean;
  valueInr: number;
  incomeInr: number;
  extraTaxInr: number;
}

export interface IfSoldToday {
  holdings: HoldingValue[];
  /** the biggest holdings one per line, then one line for the rest */
  lines: SoldTodayLine[];
  valueInr: number;
  incomeInr: number;
  /** part of incomeInr from tokens with no purchase we can see */
  incomeFromUnknownCostInr: number;
  /** tax that selling everything today would add to this year's bill (30% + 4% cess) */
  extraTaxInr: number;
}

const round = (x: number) => Math.round(x);

/** Holdings worth less than this don't get a line of their own; they're added up on the "other" line. */
export const DUST_INR = 100;
/** At most this many holdings get a line of their own. */
export const LINES_SHOWN = 5;

export { apportion };

/**
 * A holding worth this share of its token's pool reserves or more would move the price when sold: on a constant-product
 * pool, selling a share s of the total reserves fetches 2s/(1+2s) less than the spot price, about 9% at 5%.
 */
export const THIN_MARKET_SHARE = 0.05;

/**
 * A note for a holding the market can't absorb at today's price: worth 5% or more of everything its pools hold.
 * Null when it can, or when there's no reserve figure to go on.
 */
export function liquidityNote(valueInr: number, reserveUsd: number | undefined, usdInr: number): string | null {
  if (reserveUsd === undefined || !(usdInr > 0)) return null;
  const reserveInr = reserveUsd * usdInr;
  if (valueInr < THIN_MARKET_SHARE * reserveInr) return null;
  const effect = "a sale this size would move the price";
  if (valueInr > reserveInr) return `worth more than this token's whole market (about ${inr(reserveInr)}); ${effect}`;
  const pct = Math.round((valueInr / reserveInr) * 1000) / 10;
  return `about ${String(pct).replace(/\.0$/, "")}% of this token's market; ${effect}`;
}

/** Why some holdings are left out of "if you sold today": no market price, or past the 150 that get priced. */
export function unpricedNote({ unpricedCount: none, overCapCount: over = 0 }: { unpricedCount: number; overCapCount?: number }): string {
  const noPrice = (n: number) => `${n} token${n === 1 ? " has" : "s have"} no market price`;
  const notPriced = (n: number) => `${n} token${n === 1 ? " wasn't" : "s weren't"} priced (over 150 held)`;
  if (none && over) return `${noPrice(none)}, and ${over} weren't priced (over 150 held); they're left out.`;
  if (none) return `${noPrice(none)} and ${none === 1 ? "is" : "are"} left out.`;
  if (over) return `${notPriced(over)} and ${over === 1 ? "is" : "are"} left out.`;
  return "";
}

/** True when everything held (that has a price) came in without a purchase we can see, and is counted at ₹0 cost. */
export function allHeldUntraced(r: IfSoldToday): boolean {
  return r.incomeFromUnknownCostInr > 0 && r.holdings.every((h) => h.unknownCostAmount >= h.amount * (1 - 1e-9));
}

export function ifSoldToday(
  openLots: OpenLot[],
  balances: Balance[],
  usdPrices: Record<string, number>,
  usdInr: number,
  symbols: Record<string, string> = {},
  /** ₹ per token for what's held beyond every visible purchase (see untracedCostAt in tax.ts); null or absent: ₹0 */
  untracedCost?: (mint: string) => number | null,
): IfSoldToday {
  const lotsByMint = new Map<string, OpenLot[]>();
  for (const l of openLots) lotsByMint.set(l.mint, [...(lotsByMint.get(l.mint) ?? []), l]);

  const holdings: HoldingValue[] = [];
  for (const b of balances) {
    const usd = usdPrices[b.mint];
    if (!(b.amount > 0) || !(usd > 0)) continue;
    const valueInr = b.amount * usd * usdInr;
    const inrPerToken = valueInr / b.amount;
    let remaining = b.amount;
    let costInr = 0;
    let incomeInr = 0;
    // Oldest purchases first, as the sale would be matched. Each lot is its own line in Schedule VDA,
    // so a loss on one lot can't reduce the gain on another.
    for (const lot of lotsByMint.get(b.mint) ?? []) {
      if (remaining <= 0) break;
      const take = Math.min(lot.amount, remaining);
      const cost = take * lot.inrPerToken;
      costInr += cost;
      incomeInr += Math.max(0, take * inrPerToken - cost);
      remaining -= take;
    }
    // Held beyond every purchase we can see (sent in from an exchange, say): costed the way the report costs a sale
    // of it (the price the user typed, or the market estimate), and at ₹0 only when there's nothing to go on.
    const perToken = remaining > 0 ? (untracedCost?.(b.mint) ?? 0) : 0;
    const estimatedAmount = remaining > 0 && perToken > 0 ? remaining : 0;
    const unknownCostAmount = remaining > 0 && !(perToken > 0) ? remaining : 0;
    costInr += estimatedAmount * perToken;
    incomeInr += Math.max(0, estimatedAmount * (inrPerToken - perToken)) + unknownCostAmount * inrPerToken;
    const symbol = symbols[b.mint] ?? lotsByMint.get(b.mint)?.[0]?.symbol ?? `${b.mint.slice(0, 4)}…`;
    holdings.push({ mint: b.mint, symbol, amount: b.amount, valueInr: round(valueInr), costInr: round(costInr), incomeInr: round(incomeInr), unknownCostAmount, estimatedAmount });
  }
  holdings.sort((a, b) => b.incomeInr - a.incomeInr || b.valueInr - a.valueInr);

  const incomeInr = holdings.reduce((s, h) => s + h.incomeInr, 0);
  const incomeFromUnknownCostInr = round(holdings.reduce((s, h) => s + (h.amount ? (h.unknownCostAmount / h.amount) * h.valueInr : 0), 0));
  const tax = round(incomeInr * TAX_RATE);
  const extraTaxInr = tax + round(tax * CESS_RATE);

  // The biggest holdings get a line each; everything else (small balances included) shares one line, so the
  // lines always add up to the totals. The tax is split in whole rupees that sum to the total exactly.
  const listed = holdings.filter((h) => h.valueInr >= DUST_INR).slice(0, LINES_SHOWN);
  const rest = holdings.filter((h) => !listed.includes(h));
  const lines: SoldTodayLine[] = listed.map((h) => ({ symbol: h.symbol, mint: h.mint, count: 1, allSmall: false, valueInr: h.valueInr, incomeInr: h.incomeInr, extraTaxInr: 0 }));
  if (rest.length)
    lines.push({
      symbol: null,
      mint: null,
      count: rest.length,
      allSmall: rest.every((h) => h.valueInr < DUST_INR),
      valueInr: rest.reduce((s, h) => s + h.valueInr, 0),
      incomeInr: rest.reduce((s, h) => s + h.incomeInr, 0),
      extraTaxInr: 0,
    });
  apportion(
    extraTaxInr,
    lines.map((l) => l.incomeInr),
  ).forEach((t, i) => (lines[i].extraTaxInr = t));

  return {
    holdings,
    lines,
    valueInr: holdings.reduce((s, h) => s + h.valueInr, 0),
    incomeInr,
    incomeFromUnknownCostInr,
    extraTaxInr,
  };
}
