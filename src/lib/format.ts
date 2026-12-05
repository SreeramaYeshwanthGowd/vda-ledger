const inrFmt = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const inrFmt2 = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const numFmt = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 6 });

/** ₹1,23,456 */
export const inr = (n: number) => inrFmt.format(Math.round(n) || 0); // `|| 0` turns -0 into 0, so no "-₹0"
const inrCompactFmt = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", notation: "compact", maximumFractionDigits: 2 });
/** For narrow tables: exact up to ₹99,999, then ₹18.34L and ₹1.04Cr. */
export const inrShort = (n: number) => (Math.abs(Math.round(n)) >= 100_000 ? inrCompactFmt.format(Math.round(n)) : inr(n));
/** ₹1,23,456.78 */
export const inr2 = (n: number) => inrFmt2.format(Math.round(n * 100) / 100 || 0);
const subRupeeFmt = new Intl.NumberFormat("en-IN", { maximumSignificantDigits: 4, maximumFractionDigits: 20 });
/** A price per token: ₹1,234.50 or ₹80 from ₹1 up; below ₹1 to four significant digits (₹0.1235, ₹0.0000001235). */
export const perToken = (v: number) => (v >= 1 ? inr2(v).replace(/\.00$/, "") : `₹${subRupeeFmt.format(v)}`);
export const qty = (n: number) => numFmt.format(n);
/** "1 swap", "1,332 swaps" */
export const count = (n: number, word: string) => `${qty(n)} ${word}${n === 1 ? "" : "s"}`;
/** A /stats badge: "Website: 1 wallet, 12 reports" */
export const channelLabel = (name: string, wallets: number, runs: number) => `${name}: ${count(wallets, "wallet")}, ${count(runs, "report")}`;
const compactFmt =new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 2 });
const smallFmt = new Intl.NumberFormat("en-IN", { maximumSignificantDigits: 4 });
/** Short token amounts for tables: 26.2L, 1.3Cr, 1,074.7, 0.1398 */
export const qtyShort = (n: number) => (Math.abs(n) >= 100_000 ? compactFmt.format(n) : smallFmt.format(n));

/** 2025-06-01 -> 1 Jun 2025 */
export function niceDate(isoDay: string): string {
  const d = new Date(`${isoDay.slice(0, 10)}T00:00:00Z`);
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

/** 2026-12-05T04:35:00Z -> 5 Dec 2026, 10:05 IST (a moment, in Indian time) */
export function istTime(iso: string): string {
  const ist = new Date(Date.parse(iso) + 5.5 * 3600_000).toISOString();
  return `${niceDate(ist)}, ${ist.slice(11, 16)} IST`;
}

export const shortAddr =(a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

/** Financial years a user can pick, newest first, given today's FY. */
export function fyOptions(currentFy: string, count = 3): string[] {
  const y = Number(currentFy.slice(0, 4));
  return Array.from({ length: count }, (_, i) => `${y - i}-${String((y - i + 1) % 100).padStart(2, "0")}`);
}
