import { CESS_RATE, TAX_RATE, type OpenLot } from "./tax";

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
  /** held tokens that were not priced (too many to look up, or no market) */
  unpricedCount: number;
  /** symbols for priced tokens */
  symbols: Record<string, string>;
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
}

export interface IfSoldToday {
  holdings: HoldingValue[];
  valueInr: number;
  incomeInr: number;
  /** part of incomeInr from tokens with no purchase we can see */
  incomeFromUnknownCostInr: number;
  /** tax that selling everything today would add to this year's bill (30% + 4% cess) */
  extraTaxInr: number;
}

const round = (x: number) => Math.round(x);

/** Holdings worth less than this are left out of the list (still counted in the totals). */
export const DUST_INR = 100;

export function ifSoldToday(
  openLots: OpenLot[],
  balances: Balance[],
  usdPrices: Record<string, number>,
  usdInr: number,
  symbols: Record<string, string> = {},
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
    // Held but never bought in a swap we can see (e.g. sent in from an exchange): counted as free.
    const unknownCostAmount = remaining > 0 ? remaining : 0;
    incomeInr += unknownCostAmount * inrPerToken;
    const symbol = symbols[b.mint] ?? lotsByMint.get(b.mint)?.[0]?.symbol ?? `${b.mint.slice(0, 4)}…`;
    holdings.push({ mint: b.mint, symbol, amount: b.amount, valueInr: round(valueInr), costInr: round(costInr), incomeInr: round(incomeInr), unknownCostAmount });
  }
  holdings.sort((a, b) => b.incomeInr - a.incomeInr || b.valueInr - a.valueInr);

  const incomeInr = holdings.reduce((s, h) => s + h.incomeInr, 0);
  const incomeFromUnknownCostInr = round(holdings.reduce((s, h) => s + (h.amount ? (h.unknownCostAmount / h.amount) * h.valueInr : 0), 0));
  const tax = round(incomeInr * TAX_RATE);
  return {
    holdings,
    valueInr: holdings.reduce((s, h) => s + h.valueInr, 0),
    incomeInr,
    incomeFromUnknownCostInr,
    extraTaxInr: tax + round(tax * CESS_RATE),
  };
}
