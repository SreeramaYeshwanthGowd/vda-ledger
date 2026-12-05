import { shortAddr } from "./format";
import { CREDIT_TEXT } from "./credit";

// The share/blink card's footer rows (src/app/api/actions/tax/card/route.tsx), kept apart so the layout can be pinned by a
// golden fixture (src/lib/golden/unslop.golden.test.ts).

export type FooterRow = { left: string; right?: string };

const DOMAIN = "vda-ledger.vercel.app";

/**
 * Rough rendered width of a line in the card's sans face, in px: per-character widths in em, calibrated on the credit
 * line's measured ink (271 px at 22 px). Good enough to tell a row that fits from one that overprints.
 */
export function textWidth(text: string, px: number): number {
  let em = 0;
  for (const ch of text) {
    if (ch === " ") em += 0.26;
    else if (ch === "…") em += 0.9;
    else if ("iljI.,:;'|!·".includes(ch)) em += ch === "I" ? 0.35 : 0.28;
    else if ("ftr-".includes(ch)) em += 0.35;
    else if ("mwMW".includes(ch)) em += 0.85;
    else if (/[A-Z]/.test(ch)) em += 0.65;
    else if (/[0-9]/.test(ch)) em += 0.56;
    else em += 0.55;
  }
  return em * px;
}

/** A row's width: left text, then 24 px of air and the right text when there is one. */
export const rowWidth = (row: FooterRow, px: number) => textWidth(row.left, px) + (row.right ? 24 + textWidth(row.right, px) : 0);

/**
 * Footer rows: left text, and an optional right-aligned text on the same row. On the 640 px square a signed card's
 * "Solana wallet … · domain" fills the 544 px row by itself, so it gets its own row and "Not tax advice" moves down next
 * to the credit. The wide card has room for both.
 */
export function cardFooterRows({ wallet, wide, result }: { wallet: string | null; wide: boolean; result: boolean }): FooterRow[] {
  const site = wallet ? `Solana wallet ${shortAddr(wallet)} · ${DOMAIN}` : DOMAIN;
  if (wallet && !wide) return [{ left: site }, ...(result ? [{ left: CREDIT_TEXT, right: "Not tax advice" }] : [{ left: "Not tax advice" }])];
  return [{ left: site, right: "Not tax advice" }, ...(result ? [{ left: CREDIT_TEXT }] : [])];
}
