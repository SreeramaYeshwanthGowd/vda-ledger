import { count, inr } from "./format";

// The words that go with a shared result: the post (website share box, Telegram "Share on X") and the shared page's
// title and description (what X and others show under the card). One place, so they can't drift apart.

/** The post's text; the signed link goes after it. */
export function sharePostText(fy: string, taxInr: number, swaps: number): string {
  return taxInr > 0
    ? `My Solana trades for FY ${fy}: about ${inr(taxInr)} in tax under India's 30% rule, from ${count(swaps, "swap")}. Check yours:`
    : `My Solana trades for FY ${fy}: no tax due on ${count(swaps, "swap")}. Check yours:`;
}

/** The shared page's title and description. */
export function shareMeta(fy: string, taxInr: number, swaps: number): { title: string; description: string } {
  return {
    title: taxInr > 0 ? `About ${inr(taxInr)} in crypto tax for FY ${fy}` : `No crypto tax due for FY ${fy}`,
    description: `Worked out from ${count(swaps, "Solana swap")}, ${swaps === 1 ? "" : "each "}priced at the moment it happened, in rupees at that day's rate. Check your own wallet on VDA Ledger.`,
  };
}
