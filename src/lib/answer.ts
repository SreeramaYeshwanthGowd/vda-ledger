import { inr } from "./format";
import type { taxParts } from "./tax";

// The words around the answer on the results page, kept apart from the component so they can be pinned by golden
// fixtures (src/lib/golden/clarity.golden.test.ts).

type Parts = ReturnType<typeof taxParts>;

/**
 * The badges under the headline: how much of it is certain, from estimated prices, and from tokens at ₹0 cost. Only
 * parts of a rupee or more, and none when it's all certain; never a "₹0 certain" badge.
 */
export function answerBadges(p: Parts): { variant: "success" | "info" | "warning"; label: string }[] {
  if (p.estimated < 1 && p.zeroCost < 1) return [];
  return [
    ...(p.certain >= 1 ? [{ variant: "success" as const, label: `${inr(p.certain)} certain` }] : []),
    ...(p.estimated >= 1 ? [{ variant: "info" as const, label: `${inr(p.estimated)} from estimated purchase prices` }] : []),
    ...(p.zeroCost >= 1 ? [{ variant: "warning" as const, label: `${inr(p.zeroCost)} from tokens counted at ₹0 cost` }] : []),
  ];
}

/** The strictest reading (every untraced token at ₹0 cost), and which figure to file. */
export const strictLine = (strictTaxInr: number) =>
  `Counting every token we can't trace at ₹0 cost, the strictest reading, it would be ${inr(strictTaxInr)}. File with the estimate unless you can't show what you paid.`;

/** The per-sale reading next to the per-lot headline (R1-4), when they differ by a rupee or more. */
export function perSaleLine(perSaleTaxInr: number, headlineTaxInr: number): string | null {
  if (Math.abs(perSaleTaxInr - headlineTaxInr) < 1) return null;
  return `If your CA nets lots within one sale: ${inr(perSaleTaxInr)}. This page puts each purchase lot on its own line (the form takes one purchase date per line), the cautious reading.`;
}

/** What a typed price did to the tax, said next to the Apply button. */
export const taxChangeText = (fromInr: number, toInr: number) =>
  Math.round(fromInr) === Math.round(toInr) ? `Tax unchanged at ${inr(toInr)}` : `Tax changed ${inr(fromInr)} → ${inr(toInr)}`;
