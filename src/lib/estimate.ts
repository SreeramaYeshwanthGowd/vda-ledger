/**
 * Estimating a missing purchase price.
 *
 * A token sold without a known cost came into the wallet some other way: bought on an
 * exchange and sent in, received from another wallet, or already held before the history
 * we read. The best evidence of its value is the market price when it arrived:
 *  - "arrival":       it was sent in during the history; use the first such transfer's date
 *  - "history-start": no transfer found (or native SOL, which Coingecko doesn't list as a
 *                     transfer yet), so it was already held; use the first day of the history
 * The user sees the basis and date for every estimate and can overwrite it.
 */

export type EstimateBasis = "arrival" | "history-start";

export interface Arrival {
  mint: string;
  /** ISO timestamp */
  time: string;
  txHash: string;
}

export interface EstimatePlan {
  mint: string;
  basis: EstimateBasis;
  /** ISO timestamp the price is taken at */
  at: string;
  txHash?: string;
}

export interface Estimate extends EstimatePlan {
  /** INR per token, or null if no market price existed then */
  inrPerToken: number | null;
}

/** For each mint, the earliest arrival, else the start of the history. */
export function planEstimates(mints: string[], arrivals: Arrival[], historyStart: string): EstimatePlan[] {
  const first = new Map<string, Arrival>();
  for (const a of arrivals) {
    const cur = first.get(a.mint);
    if (!cur || a.time < cur.time) first.set(a.mint, a);
  }
  return mints.map((mint) => {
    const a = first.get(mint);
    return a ? { mint, basis: "arrival", at: a.time, txHash: a.txHash } : { mint, basis: "history-start", at: historyStart };
  });
}

/** Human wording for the basis, used in the UI and the CSV. */
export function basisText(basis: EstimateBasis, day: string): string {
  return basis === "arrival" ? `market price on ${day}, when it arrived in the wallet` : `market price on ${day}, already held when the history starts`;
}
