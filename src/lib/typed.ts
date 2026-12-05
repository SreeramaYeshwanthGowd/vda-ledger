// A purchase price the user types for a token with no visible purchase: as the total they paid for the
// tokens sold (what most people remember) or per token. The report always works in ₹ per token.

export type PriceUnit = "total" | "token";

/** ₹ per token from what was typed: a total is spread over the `amount` sold. */
export function perTokenFrom(value: number, unit: PriceUnit, amount: number): number {
  return unit === "total" ? (amount > 0 ? value / amount : 0) : value;
}

/** What the box shows for a stored ₹-per-token price, in the unit picked; null when nothing is stored. */
export function shownValue(perToken: number | undefined, unit: PriceUnit, amount: number): number | null {
  if (perToken === undefined || !(perToken > 0)) return null;
  return unit === "total" ? perToken * amount : perToken;
}

/** A cost more than this many times what the tokens sold for is almost certainly a slip (a total typed as per token). */
export const LOOKS_WRONG_FACTOR = 100;

/** True when a per-token price would make these tokens cost over 100 times what they sold for: ask before using it. */
export function looksLikeTotal(perToken: number, amount: number, considerationInr: number): boolean {
  return perToken * amount > LOOKS_WRONG_FACTOR * Math.max(considerationInr, 1);
}
