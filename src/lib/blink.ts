import { cardUrl, type Action } from "./actions";
import { CREDIT_TEXT } from "./credit";
import { count, inr, qty } from "./format";
import { sha256Hex } from "./proof";
import { taxParts, toEfilingCsv, type TaxReport } from "./tax";

// The blink's answer, kept apart from the route so its rules can be tested: a press never waits longer
// than BUDGET_MS, and a card shows a figure only once the full report behind it is ready.

/**
 * How long one press waits for the report. Wallets show a spinner meanwhile and Vercel stops the
 * function at 60 s; a busy wallet's first look can take longer than either should wait.
 */
export const BUDGET_MS = 15_000;

export const TIMED_OUT = Symbol("timed out");

/** The longest a press waits for the store of finished results; the rest of the budget is the report's. */
export const STORE_WAIT_MS = 2_000;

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
  /** `to`: the moment the report reads up to (ISO), so it can be rebuilt as of then */
  data?: { to: string };
}

/** All the answer card needs from a finished report: small enough to keep in a shared store. */
export interface CardSummary {
  totals: TaxReport["totals"];
  swapsInYear: number;
  estimated: boolean;
  failedMints: number;
  /** when the report was finished (ISO) */
  at: string;
  /** the moment the report reads up to (ISO): the website rebuilds the same file "as of" it */
  asOf?: string;
  /** SHA-256 of the report's ITR file (toEfilingCsv, capital gains): what "Record on Solana" writes in the memo */
  csvSha256?: string;
}

export const summarize = ({ report, estimated, failedMints, data }: Built): CardSummary => ({
  totals: report.totals,
  swapsInYear: report.swapsInYear,
  estimated,
  failedMints,
  at: new Date().toISOString(),
  ...(data?.to ? { asOf: data.to } : {}),
});

/** A result whose prices all loaded: the only kind that is kept, and the only kind that can be recorded. */
export const complete = (s: { failedMints: number }) => s.failedMints === 0;

/** Finished results are kept this long, so "Check again" (on any server instance) answers at once. */
export const RESULT_TTL_MS = 10 * 60_000;

/** Where finished results are kept: Upstash when it's set up (shared by every instance), else this instance's memory. */
export interface ResultStore {
  get(key: string): Promise<CardSummary | null>;
  set(key: string, value: CardSummary): Promise<void>;
}

/** This instance's memory, for RESULT_TTL_MS; at most 500 results, the oldest making room. */
export function memoryStore(): ResultStore {
  const items = new Map<string, { until: number; value: CardSummary }>();
  return {
    async get(key) {
      const hit = items.get(key);
      if (!hit || Date.now() >= hit.until) {
        items.delete(key);
        return null;
      }
      return hit.value;
    },
    async set(key, value) {
      items.delete(key);
      if (items.size >= 500) items.delete(items.keys().next().value!);
      items.set(key, { until: Date.now() + RESULT_TTL_MS, value });
    },
  };
}

export type Press = { kind: "result"; summary: CardSummary } | { kind: "working"; work: Promise<unknown> };

/**
 * One press of the blink: a finished result from the store if there is one, else the report (joining a run already
 * going on this instance), waited for up to `budgetMs`. A finished report is stored before it's shown, so a press that
 * timed out leaves its result for the next press. Never a figure from anything but a finished report.
 * A result whose prices failed to load isn't stored, so the next press tries again. With `asOf` (a record for the
 * report as it stood then), only a stored result of that same moment counts, and the frozen result isn't stored.
 */
export async function press(
  key: string,
  runs: Map<string, Promise<CardSummary>>,
  store: ResultStore,
  build: () => Promise<Built>,
  budgetMs: number,
  opts: { asOf?: string } = {},
): Promise<Press> {
  // The store lookup counts against the budget too (R1-7): the whole press answers within budgetMs.
  const started = Date.now();
  const got = await within(store.get(key).catch(() => null), Math.min(budgetMs, STORE_WAIT_MS));
  const stored = got === TIMED_OUT ? null : got;
  if (stored && (!opts.asOf || stored.asOf === opts.asOf)) return { kind: "result", summary: stored };
  const work = shared(runs, opts.asOf ? `${key}@${opts.asOf}` : key, async () => {
    const built = await build();
    const summary = { ...summarize(built), csvSha256: await sha256Hex(toEfilingCsv(built.report)) };
    if (!opts.asOf && complete(summary)) await store.set(key, summary).catch(() => undefined);
    return summary;
  });
  const done = await within(work, Math.max(0, budgetMs - (Date.now() - started)));
  return done === TIMED_OUT ? { kind: "working", work: work.then(() => undefined, () => undefined) } : { kind: "result", summary: done };
}

const openLink = (fy: string, label: string, frozen?: { asof: string; sha: string } | null) => ({
  type: "external-link" as const,
  label,
  href: `/api/actions/tax/open?${new URLSearchParams({ fy, ...(frozen ?? {}) })}`,
});

/**
 * The answer card. Every figure on it comes straight from a finished report. A complete result's links carry the
 * report's "as of" time and its ITR file's SHA-256, so "Record on Solana" records the file this card was worked out
 * from, and the full report rebuilds that same file. A result whose prices failed offers Check again instead.
 */
export async function resultAction(origin: string, fy: string, from: Built | CardSummary): Promise<Action> {
  const summary = "report" in from ? summarize(from) : from;
  const { totals: t, swapsInYear, estimated, failedMints } = summary;
  const report = { swapsInYear };
  const frozen = complete(summary) && summary.asOf && summary.csvSha256 ? { asof: summary.asOf, sha: summary.csvSha256 } : null;
  const open = openLink(fy, "See every swap and download for ITR", frozen);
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
    // "Record on Solana": the wallet signs a memo with the ITR file's SHA-256 (see the record route). The only button that
    // asks for a signature, and it says so. Not offered while some prices are missing: that file isn't the real one.
    links: {
      actions: complete(summary)
        ? [open, { type: "transaction", label: "Record on Solana", href: `/api/actions/tax/record?${new URLSearchParams({ fy, ...(frozen ? { asof: frozen.asof } : {}) })}` }]
        : [open, { type: "post", label: "Check again", href: `/api/actions/tax?fy=${fy}` }],
    },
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
