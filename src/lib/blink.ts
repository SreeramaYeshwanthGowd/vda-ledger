import { cardUrl, type Action } from "./actions";
import { CREDIT_TEXT } from "./credit";
import { count, inr, qty } from "./format";
import { taxParts, type TaxReport } from "./tax";

// The blink's answer, kept apart from the route so its rules can be tested: a press never waits longer
// than BUDGET_MS, and a card shows a figure only once the full report behind it is ready.

/**
 * How long one press waits for the report. Wallets show a spinner meanwhile and Vercel stops the
 * function at 60 s; a busy wallet's first look can take longer than either should wait.
 */
export const BUDGET_MS = 15_000;

export const TIMED_OUT = Symbol("timed out");

/** `work`'s result, or TIMED_OUT if it isn't ready within `ms`. The work itself carries on either way. */
export async function within<T>(work: Promise<T>, ms: number): Promise<T | typeof TIMED_OUT> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<typeof TIMED_OUT>((resolve) => {
    timer = setTimeout(() => resolve(TIMED_OUT), ms);
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** One run per key while it's in flight: pressing again for the same wallet and year joins the first run. */
export function shared<T>(runs: Map<string, Promise<T>>, key: string, start: () => Promise<T>): Promise<T> {
  let run = runs.get(key);
  if (!run) {
    run = start().finally(() => runs.delete(key));
    runs.set(key, run);
  }
  return run;
}

/** What buildReport() hands back, as far as the card needs it. */
export interface Built {
  report: TaxReport;
  estimated: boolean;
  failedMints: number;
}

const openLink = (fy: string, label: string) => ({ type: "external-link" as const, label, href: `/api/actions/tax/open?fy=${fy}` });

/** The answer card. Every figure on it comes straight from the report. */
export async function resultAction(origin: string, fy: string, { report, estimated, failedMints }: Built): Promise<Action> {
  const t = report.totals;
  const open = openLink(fy, "See every swap and download for ITR");
  if (report.swapsInYear === 0) {
    return {
      type: "action",
      icon: await cardUrl(origin, { fy, taxInr: 0, gainsInr: 0, swaps: 0 }),
      title: `No swaps found in FY ${fy}`,
      description: "We found no trades from this wallet in Solana apps this year, so there's nothing to report. Using another wallet too? Add it on the website.",
      label: "Open VDA Ledger",
      links: { actions: [open] },
    };
  }
  const estimatedTax = taxParts(t).estimated; // the same rupees as the website's "from estimated purchase prices"
  return {
    type: "action",
    icon: await cardUrl(origin, { fy, taxInr: t.totalTaxInr, gainsInr: t.incomeInr, swaps: report.swapsInYear }),
    title: t.totalTaxInr > 0 ? `You owe about ${inr(t.totalTaxInr)} for FY ${fy}` : `No tax due on your swaps in FY ${fy}`,
    description: [
      t.totalTaxInr > 0
        ? `30% of ${inr(t.incomeInr)} in taxable gains from ${count(report.swapsInYear, "swap")}, plus a 4% cess.`
        : report.swapsInYear === 1
          ? "Your swap made no gain. It still goes in your return, with income of ₹0."
          : `None of your ${qty(report.swapsInYear)} swaps made a gain. They still go in your return, with income of ₹0.`,
      t.totalTaxInr > 0 && t.ignoredLossInr < 0
        ? t.incomeInr + t.ignoredLossInr < 0
          ? `Overall these swaps lost ${inr(-(t.incomeInr + t.ignoredLossInr))}, and the tax is still due: Indian law taxes each gain on its own.`
          : `${inr(-t.ignoredLossInr)} of losses can't lower it: Indian law doesn't allow that.`
        : "",
      estimated && estimatedTax >= 1 ? `${inr(estimatedTax)} of it uses estimated purchase prices; type in what you really paid on the website.` : "",
      failedMints > 0
        ? `Prices for ${count(failedMints, "token")} couldn't be loaded just now, so ${failedMints === 1 ? "it counts" : "they count"} at ₹0 cost and the figure may be high. Check again in a minute.`
        : "",
      `Not tax advice. ${CREDIT_TEXT}.`,
    ]
      .filter(Boolean)
      .join(" "),
    label: "Open the full report",
    links: { actions: [open] },
  };
}

/** The card for a report that isn't ready within the budget: no figures, a way to check again, and the website. */
export async function workingAction(origin: string, fy: string): Promise<Action> {
  return {
    type: "action",
    icon: await cardUrl(origin),
    title: "Still reading this wallet's swaps",
    description:
      "This wallet has a lot of them, so the first look takes longer than a blink can wait. We're still working on it: press Check again in a moment, or open the full report, which shows each step as it goes. Nothing is signed and no funds move.",
    label: "Check again",
    links: {
      actions: [
        { type: "post", label: "Check again", href: `/api/actions/tax?fy=${fy}` },
        openLink(fy, "Open the full report"),
      ],
    },
  };
}
