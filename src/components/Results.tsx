"use client";

import { useMemo, useState } from "react";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Stack } from "@astryxdesign/core/Stack";
import { Grid } from "@astryxdesign/core/Grid";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Button } from "@astryxdesign/core/Button";
import { Banner } from "@astryxdesign/core/Banner";
import { Badge } from "@astryxdesign/core/Badge";
import { Link } from "@astryxdesign/core/Link";
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { NumberInput } from "@astryxdesign/core/NumberInput";
import { DateInput } from "@astryxdesign/core/DateInput";
import type { ISODateString } from "@astryxdesign/core/Calendar";
import { Table, useTableTreeData, useTableTreeState, proportional, pixel } from "@astryxdesign/core/Table";
import { useMediaQuery } from "@astryxdesign/core/hooks";
import { advanceTaxLeft, fyOf, nextAdvanceTax, perSaleTaxInr, surchargeMayApply, taxParts, toEfilingCsv, toScheduleVdaCsv, type IncomeHead, type TaxReport } from "@/lib/tax";
import { answerBadges, perSaleLine, strictLine, taxChangeText } from "@/lib/answer";
import Disclosure from "./Disclosure";
import { buildTree, type TreeNode } from "@/lib/tree";
import { looksLikeTotal, perTokenFrom, shownValue, type PriceUnit } from "@/lib/typed";
import { count, inr, inrShort, niceDate, perToken, qty, qtyShort, shortAddr } from "@/lib/format";
import type { Proof } from "@/lib/proof";
import { allHeldUntraced, DUST_INR, ifSoldToday, liquidityNote, unpricedNote, type HoldingsData, type IfSoldToday } from "@/lib/holdings";
import { CREDIT_TEXT, CREDIT_URL } from "@/lib/credit";
import { SAMPLE_WALLETS } from "@/lib/samples";
import type { CostEntry } from "./ReportApp";
import Waiting from "./Waiting";

interface Props {
  report: TaxReport;
  wallets: string[];
  warnings: string[];
  /** token logos by mint, from Coingecko */
  images: Record<string, string>;
  coveredTo: string;
  costs: Record<string, CostEntry>;
  onCost: (mint: string, value: number) => void;
  /** the day the user says they bought a token whose price they typed (YYYY-MM-DD), or undefined */
  onCostDate: (mint: string, day: string | undefined) => void;
  /** Schedule VDA's head of income, written into both files */
  incomeHead: IncomeHead;
  onIncomeHead: (head: IncomeHead) => void;
  /** market estimates for missing purchase prices are loading */
  estimating: boolean;
  /** when this run started (Date.now()), to show how long the wait has been */
  since: number;
  /** the year before, if the wallet swapped in it: offered when this year has no swaps */
  earlier: { fy: string; swaps: number } | null;
  /** run the report again for another financial year */
  onPickFy: (fy: string) => void;
  /** the report shown uses those estimates */
  usingEstimates: boolean;
  canUseEstimates: boolean;
  onToggleEstimates: () => void;
  /** tax if every token with no known purchase counted as free: the upper bound */
  strictTaxInr: number;
  /** what a shared card shows (market estimates, no typed prices), or null if it isn't known here */
  cardTaxInr: number | null;
  /** what the wallets hold now, at today's prices (current year only; null until loaded) */
  holdings: HoldingsData | null;
  /** ₹ per token for a held token with no visible purchase, sold at the given time, as the report would cost it */
  untracedCost: (mint: string, atMs: number) => number | null;
  usdInrNow: number;
  /** each wallet in the report: has it signed, and which connected extension can sign for it */
  signStatus: { address: string; signed: boolean; walletName?: string }[];
  onSign: (address: string) => void;
  proof: Proof | null;
  canAnchor: boolean;
  anchoring: boolean;
  onAnchor: () => void;
  /** last error from a wallet action, shown next to the proof buttons */
  error: string;
}

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

const Attribution = () => (
  <Text type="supporting" color="secondary">
    <Link href={CREDIT_URL} isExternalLink>
      {CREDIT_TEXT}
    </Link>
  </Text>
);

/** One part of the page, from the answer down to the evidence: a heading that says what it shows. */
function Part({ title, hint, children }: { title: string; hint: string; children: React.ReactNode }) {
  return (
    <VStack gap={4}>
      <VStack gap={1}>
        <Heading level={2}>{title}</Heading>
        <Text color="secondary">{hint}</Text>
      </VStack>
      {children}
    </VStack>
  );
}

/** A banner that starts as one line and opens from its title as well as its chevron. */
function FoldBanner({ status, title, children }: { status: "info" | "warning"; title: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Banner
      status={status}
      collapsible={{ isOpen: open, onOpenChange: setOpen }}
      title={
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          style={{ font: "inherit", color: "inherit", background: "none", border: 0, padding: 0, textAlign: "left", cursor: "pointer" }}
        >
          {title}
        </button>
      }
    >
      {children}
    </Banner>
  );
}

/** "If you sold everything you hold today": live prices against the purchases not yet sold. */
function SoldToday({ result, data, taxSoFar, usdInr }: { result: IfSoldToday; data: HoldingsData; taxSoFar: number; usdInr: number }) {
  const at = new Date(data.pricedAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
  // Tokens that arrived without a swap we can see count at ₹0 cost, so the extra tax is a ceiling, not an estimate.
  const untraced = result.incomeFromUnknownCostInr > 0;
  // Everything held came in that way (say, coins moved in from an exchange): lead with what we can't see, not a scary figure.
  const allUntraced = allHeldUntraced(result);
  const narrow = useMediaQuery("(max-width: 639px)");
  return (
    <Card padding={6} elevation="low">
      <VStack gap={4}>
        <VStack gap={1}>
          <Text size="lg" weight="semibold">
            If you sold everything you hold today
          </Text>
          <Text color="secondary">
            {result.extraTaxInr > 0 && allUntraced
              ? `What this wallet holds is worth ${inr(result.valueInr)} at today's prices (${at}), but it came in without a swap we can see (bought on an exchange and sent here, for example), so we can't see what you paid. Moving your own coins in isn't taxed. Only if you sold it all now, and counting it at ₹0 cost, the strictest reading, would it add up to ${inr(result.extraTaxInr)} to this year's tax; what you really paid lowers that.`
              : result.extraTaxInr > 0
                ? `At today's prices (${at}) what you hold is worth ${inr(result.valueInr)}. Selling it all now would add ${untraced ? "up to" : "about"} ${inr(result.extraTaxInr)} to this year's tax: 30% of ${inr(result.incomeInr)} in gains, plus the 4% cess.`
                : `At today's prices (${at}) what you hold is worth ${inr(result.valueInr)}, less than you paid for it, so selling it all now would add no tax. The losses can't lower the tax you already owe.`}
          </Text>
          {result.extraTaxInr > 0 && untraced && !allUntraced && (
            <Text color="secondary">
              {inr(result.incomeFromUnknownCostInr)} of what you hold came into the wallet without a swap we can see (bought on an exchange and sent here, for example), so
              it counts at ₹0 cost, the strictest reading. Whatever you really paid for it lowers that extra tax.
            </Text>
          )}
        </VStack>
        {result.extraTaxInr > 0 && (
          <Grid columns={{ minWidth: 170, repeat: "fit" }} gap={3}>
            <Tile label="Worth today" value={inr(result.valueInr)} />
            <Tile label={untraced ? "Extra tax if sold today, at most" : "Extra tax if sold today"} value={inr(result.extraTaxInr)} tone="accent" />
            {/* Whole rupees added, so "then" is exactly the headline plus the tile beside it. */}
            <Tile label="This year's tax, then" value={inr(Math.round(taxSoFar) + Math.round(result.extraTaxInr))} note={`Now ${inr(taxSoFar)}`} />
          </Grid>
        )}
        {result.extraTaxInr > 0 && (
          // Every holding is on a line (the small ones together), so the lines add up to the tiles above. On a phone each
          // holding is the name, then its figures under it, the same for every holding.
          <VStack gap={narrow ? 3 : 1}>
            {result.lines.map((l) => (
              <Stack key={l.symbol ?? "other"} direction={narrow ? "vertical" : "horizontal"} gap={narrow ? 0.5 : 2} wrap="wrap">
                <Text weight="semibold">
                  {l.symbol ??
                    (l.allSmall
                      ? `${qty(l.count)} small balance${l.count === 1 ? ` (under ${inr(DUST_INR)})` : `s (each under ${inr(DUST_INR)})`}`
                      : `${qty(l.count)} other token${l.count === 1 ? "" : "s"}`)}
                </Text>
                <Text color="secondary" hasTabularNumbers>
                  worth {inr(l.valueInr)} · {l.incomeInr > 0 ? `gain ${inr(l.incomeInr)} · ${inr(l.extraTaxInr)} more tax` : "no gain"}
                </Text>
                {/* From Coingecko's pool reserves: a holding this big next to its market wouldn't fetch today's price. */}
                {/* Text in the warning colour, allowed to wrap: a pill would cut it short on a phone. */}
                {l.mint && liquidityNote(l.valueInr, data.reserveUsd?.[l.mint], usdInr) && (
                  <Text type="supporting" style={{ color: "var(--color-text-warning)" }}>
                    {liquidityNote(l.valueInr, data.reserveUsd?.[l.mint], usdInr)}
                  </Text>
                )}
              </Stack>
            ))}
          </VStack>
        )}
        <Text type="supporting" color="secondary">
          Each token is matched against your oldest purchases not yet sold, as a real sale would be. Losses on one purchase can&apos;t lower the tax on another.
          {result.holdings.some((h) => h.estimatedAmount > 0) &&
            " Where we can't see a purchase, it's costed as in your answer above: at the price you typed, or the market estimate."}
          {unpricedNote(data) && ` ${unpricedNote(data)}`}
        </Text>
        <Attribution />
      </VStack>
    </Card>
  );
}

function Tile({ label, value, note, tone }: { label: string; value: string; note?: string; tone?: "accent" | "warning" }) {
  return (
    <Card variant={tone === "accent" ? "orange" : tone === "warning" ? "yellow" : "muted"} padding={4}>
      <VStack gap={1}>
        <Text type="supporting" color="secondary">
          {label}
        </Text>
        <Text size="2xl" weight="semibold" hasTabularNumbers>
          {value}
        </Text>
        {note && (
          <Text type="supporting" color="secondary">
            {note}
          </Text>
        )}
      </VStack>
    </Card>
  );
}

const TOKENS_SHOWN = 25;

/** A typed price in words: ₹5, ₹1,250.50, ₹0.0008 */
const price = perToken;

/**
 * Share the answer as a link that X, WhatsApp and Telegram show as a card. The server works the
 * number out again and signs it, so a shared card can't be edited into a different figure.
 */
function ShareRow({ wallet, fy, typedPrices, cardTaxInr, shownTaxInr }: { wallet: string; fy: string; typedPrices: boolean; cardTaxInr: number | null; shownTaxInr: number }) {
  // The card is worked out on the server from market data alone, so it can differ from a figure changed on this page.
  const differs = cardTaxInr !== null && Math.round(cardTaxInr) !== Math.round(shownTaxInr);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  // Listing on the public usage page is the owner's choice, off by default.
  const [list, setList] = useState(false);

  async function prepare(): Promise<{ url: string; text: string }> {
    const res = list
      ? await fetch("/api/share", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet, fy }) })
      : await fetch(`/api/share?${new URLSearchParams({ wallet, fy })}`);
    const body = await res.json();
    if (!res.ok) throw new Error(body.error ?? "Couldn't prepare the card.");
    return body;
  }

  async function onX() {
    // Open the window now, while the click still counts, then point it at X once the link is ready.
    const win = window.open("", "_blank");
    setBusy(true);
    setError("");
    try {
      const { url, text } = await prepare();
      const intent = `https://x.com/intent/post?${new URLSearchParams({ text, url })}`;
      if (win) win.location.href = intent;
      else window.location.assign(intent);
    } catch (e) {
      win?.close();
      setError(e instanceof Error ? e.message : "Couldn't prepare the card.");
    } finally {
      setBusy(false);
    }
  }

  async function onCopy() {
    setBusy(true);
    setError("");
    try {
      const { url } = await prepare();
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't copy the link.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <VStack gap={2} className="print:hidden">
      <HStack gap={2} vAlign="center" wrap="wrap">
        <Button variant="secondary" size="sm" label="Share on X" isLoading={busy} onClick={() => void onX()} />
        <Button variant="ghost" size="sm" label={copied ? "Link copied" : "Copy share link"} isDisabled={busy} onClick={() => void onCopy()} />
        <Text type="supporting" color="secondary">
          Shows your tax as a card, with your wallet address.
          {differs
            ? ` The card shows ${inr(cardTaxInr ?? 0)}: it's worked out on our server from market data, so nobody can edit the number, and it can't carry changes you made here.`
            : typedPrices && cardTaxInr === null
              ? " It uses market estimates, not the prices you typed."
              : ""}
        </Text>
      </HStack>
      <CheckboxInput label="Also list it on the public usage page" description="Shows the wallet and the tax on /stats. Off unless you tick it." value={list} onChange={setList} size="sm" />
      {error && <Banner status="error" title={error} collapsible={false} />}
    </VStack>
  );
}

export default function Results({
  report,
  wallets,
  warnings,
  images,
  coveredTo,
  costs,
  onCost,
  onCostDate,
  incomeHead,
  onIncomeHead,
  estimating,
  since,
  earlier,
  onPickFy,
  usingEstimates,
  canUseEstimates,
  onToggleEstimates,
  strictTaxInr,
  cardTaxInr,
  holdings,
  untracedCost,
  usdInrNow,
  signStatus,
  onSign,
  proof,
  canAnchor,
  anchoring,
  onAnchor,
  error,
}: Props) {
  const t = report.totals;
  const isCurrentYear = fyOf(new Date()) === report.fy;
  const today = new Date().toISOString().slice(0, 10);
  // Advance tax applies once the year's total tax reaches ₹10,000; the next date by the calendar in India.
  const nextInstalment = nextAdvanceTax(report.fy, t.totalTaxInr);
  // Whole rupees that add up exactly to the headline.
  const parts = taxParts(t);
  // Every sale's gain and loss together. Negative for a trader who lost money overall and still owes tax.
  const net = t.incomeInr + t.ignoredLossInr;
  const stillUnknown = report.unknownCost.filter((u) => u.source === "unknown").length;
  const estimatedCount = report.unknownCost.filter((u) => u.source === "estimate").length;
  const manualCount = report.unknownCost.filter((u) => u.source === "manual").length;
  // How the tokens with no visible purchase got their cost; every one is in exactly one group.
  const kinds = [
    estimatedCount > 0 && `${estimatedCount} estimated`,
    manualCount > 0 && `${manualCount} priced by you`,
    stillUnknown > 0 && `${stillUnknown} counted at ₹0 cost`,
  ].filter((k): k is string => !!k);
  // Tokens still counted at ₹0 first: those are the ones worth typing a price for. One the user has typed a price for
  // keeps its place, so the row being edited doesn't jump out of view.
  const first = (u: (typeof report.unknownCost)[number]) => Number(u.source === "unknown" || u.mint in costs);
  const needsPrice = [...report.unknownCost].sort((a, b) => first(b) - first(a));
  // Per token: how the user is typing the price ("Total paid" by default), and a per-token price held back to ask about.
  const [units, setUnits] = useState<Record<string, PriceUnit>>({});
  // Advance tax the user says they've already paid this year, to show what's left by the next date.
  const [paid, setPaid] = useState<number | null>(null);
  const [confirm, setConfirm] = useState<{ mint: string; value: number } | null>(null);
  // The last typed price: which token, and the tax just before it, for "Tax changed ₹71 → ₹818" next to its Apply.
  const [changed, setChanged] = useState<{ mint: string; fromInr: number } | null>(null);
  const fileBase = `schedule-vda-fy${report.fy}-${wallets.map(shortAddr).join("-").replace(/…/g, "")}`;
  const undated = report.rows.filter((r) => !r.acquiredOn).length;
  // No swaps at all in the year (priced or not): nothing to break down, file or share.
  const noSwaps = report.swapsInYear === 0 && report.unpriced.length === 0;
  // Only a sample wallet's owner could sign for it, so point at a real signed report instead.
  const isSample = wallets.every((w) => SAMPLE_WALLETS.has(w));

  // A price box takes its value on Enter or when it loses focus; Apply makes that a visible step. Pressing it already
  // moves focus off the box, and this covers a box that keeps focus. A keyboard user on the button keeps their place.
  const applyTyped = () => {
    const el = document.activeElement;
    if (el instanceof HTMLInputElement) el.blur();
  };

  // Notes on how the swaps were read: repairs, price checks, Coingecko's flags, and anything left out.
  const checks = [
    ...warnings,
    ...(report.unpriced.length
      ? [
          `${qty(report.unpriced.length)} ${report.unpriced.length === 1 ? "swap" : "swaps"} had no price for either token and ${report.unpriced.length === 1 ? "was" : "were"} left out; usually dust or spam tokens.`,
        ]
      : []),
  ];

  const [showAllUnknown, setShowAllUnknown] = useState(false);
  const unknownShown = showAllUnknown ? needsPrice : needsPrice.slice(0, 5);

  const soldToday = useMemo(() => {
    if (!holdings || !isCurrentYear) return null;
    const at = Date.parse(holdings.pricedAt);
    return ifSoldToday(report.openLots, holdings.balances, holdings.usdPrices, usdInrNow, holdings.symbols, (mint) => untracedCost(mint, at));
  }, [holdings, isCurrentYear, report.openLots, usdInrNow, untracedCost]);

  const [showAllTokens, setShowAllTokens] = useState(false);
  const fullTree = useMemo(() => buildTree(report), [report]);
  const tree = showAllTokens ? fullTree : fullTree.slice(0, TOKENS_SHOWN);

  return (
    <>
      {/* The answer, as a person would ask it. */}
      <Part title="Your answer" hint={`FY ${report.fy} · ${wallets.map(shortAddr).join(", ")} · ${count(report.swapsInYear, "swap")}${isCurrentYear ? ` up to ${niceDate(coveredTo)}` : ""}`}>
        <Card padding={6} elevation="low">
          <VStack gap={5}>
            {/* Announced to screen readers when it changes: from "Working out what you paid…" to the answer. */}
            <div aria-live="polite">
            {t.totalTaxInr > 0 && estimating ? (
              // Until estimates arrive, tokens with no visible purchase count at ₹0 cost: a ceiling that can be far above the
              // answer (₹7,301 vs ₹71 on the casual sample), so no figure is shown until the real one is ready.
              <VStack gap={2}>
                <Heading level={3} type="display-2">
                  Working out what you paid…
                </Heading>
                <Text type="large" weight="normal" color="secondary">
                  Some tokens came into this wallet without a swap we can see, so we&apos;re looking up their market prices to estimate what you paid. Your tax shows
                  here in a few more seconds.
                </Text>
                <Waiting label="Looking up prices…" since={since} />
              </VStack>
            ) : t.totalTaxInr > 0 ? (
              <VStack gap={2}>
                <Heading level={3} type="display-2">
                  You owe about {inr(t.totalTaxInr)}
                </Heading>
                <Text type="large" weight="normal" color="secondary">
                  That is 30% of {inr(t.incomeInr)} in taxable gains, plus a 4% cess (a small extra tax on the tax) of {inr(t.cessInr)}.
                </Text>
                {t.ignoredLossInr < 0 && (
                  <Text type="large" weight="normal" color="secondary">
                    {net < 0
                      ? `Overall these swaps lost ${inr(-net)}, and the tax is still due: Indian law taxes each gain on its own, and a loss can't be set against it or carried to next year.`
                      : `Your ${inr(-t.ignoredLossInr)} of losses can't lower it: Indian law taxes each gain on its own. If they could, the taxable gain would be ${inr(net)}.`}
                  </Text>
                )}
                {answerBadges(parts).length > 0 && (
                  <HStack gap={2} wrap="wrap">
                    {answerBadges(parts).map((b) => (
                      <Badge key={b.label} variant={b.variant} label={b.label} />
                    ))}
                  </HStack>
                )}
                {surchargeMayApply(t.incomeInr) && (
                  <Text color="secondary">
                    With ₹50 lakh or more in taxable gains, a surcharge on the tax may apply on top of this (10% or more, depending on your total income). It isn&apos;t
                    included here: ask your CA.
                  </Text>
                )}
                {usingEstimates && strictTaxInr > t.totalTaxInr + 1 && <Text color="secondary">{strictLine(strictTaxInr)}</Text>}
                {perSaleLine(perSaleTaxInr(t), t.totalTaxInr) && <Text color="secondary">{perSaleLine(perSaleTaxInr(t), t.totalTaxInr)}</Text>}
              </VStack>
            ) : noSwaps ? (
              // Nothing to report: say why, and where else to look, instead of a page of ₹0.
              <VStack gap={3}>
                <Heading level={3} type="display-2">
                  No swaps in FY {report.fy}
                </Heading>
                <Text type="large" weight="normal" color="secondary">
                  {wallets.length > 1 ? "These wallets" : "This wallet"} made no swaps in Solana trading apps{" "}
                  {isCurrentYear ? `from 1 Apr ${report.fy.slice(0, 4)} to ${niceDate(coveredTo)}` : `in FY ${report.fy}`}, so there&apos;s no tax to work out here.
                </Text>
                {earlier && (
                  <HStack gap={3} vAlign="center" wrap="wrap">
                    <Button variant="primary" label={`See FY ${earlier.fy}`} onClick={() => onPickFy(earlier.fy)} />
                    <Text color="secondary">
                      {wallets.length > 1 ? "They" : "It"} made {qty(earlier.swaps)} swap{earlier.swaps === 1 ? "" : "s"} that year.
                    </Text>
                  </HStack>
                )}
                <VStack gap={1}>
                  <Text color="secondary">
                    Trade from another wallet, or through a trading bot? Add it above with &ldquo;+ Add another wallet you own&rdquo;.
                  </Text>
                  <Text color="secondary">
                    Only moved coins in from an exchange? Moving your own coins isn&apos;t a sale, so it isn&apos;t taxed. Trades made on the exchange itself aren&apos;t
                    read here; the exchange&apos;s own tax report covers them.
                  </Text>
                </VStack>
              </VStack>
            ) : (
              <VStack gap={2}>
                <Heading level={3} type="display-2">
                  No tax due on these swaps
                </Heading>
                <Text type="large" weight="normal" color="secondary">
                  None of your swaps this year made a gain. They still go in Schedule VDA, with income of ₹0.
                </Text>
              </VStack>
            )}
            </div>
            {/* While prices are looked up these would be the ₹0-cost ceiling dressed as the answer: wait for the real ones. */}
            {!noSwaps && !(estimating && t.totalTaxInr > 0) && (
              <Grid columns={{ minWidth: 170, repeat: "fit" }} gap={3}>
                <Tile label="Tax to pay (30% + 4%)" value={inr(t.totalTaxInr)} tone="accent" />
                <Tile label="Taxable gains" value={inr(t.incomeInr)} note="Sum of every sale that made money" />
                <Tile label="Total sale value" value={inr(t.considerationInr)} note={`What you paid: ${inr(t.costInr)}`} />
                <Tile label="Losses the law ignores" value={inr(-t.ignoredLossInr)} tone={t.ignoredLossInr < 0 ? "warning" : undefined} note="They can't lower your tax" />
              </Grid>
            )}
            <Attribution />
            {wallets.length === 1 && !estimating && !noSwaps && (
              <ShareRow wallet={wallets[0]} fy={report.fy} typedPrices={Object.keys(costs).length > 0} cardTaxInr={cardTaxInr} shownTaxInr={t.totalTaxInr} />
            )}
          </VStack>
        </Card>

        {/* While estimates load, the figures below would still count every untraced token at ₹0 and say
            it had "no price", which isn't known yet. Wait for the real figures. */}
        {nextInstalment && t.totalTaxInr > 0 && !estimating && (
          <Banner status="info" title={`Advance tax: next instalment due ${niceDate(nextInstalment.due)}`} collapsible={false}>
            <VStack gap={3} padding={4}>
              <Text>
                If your total tax for the year is ₹10,000 or more, you pay it in instalments. By {niceDate(nextInstalment.due)},{" "}
                {Math.round(nextInstalment.share * 100)}% of the year&apos;s tax should be paid: for these swaps alone, {inr(nextInstalment.cumulativeInr)}.
              </Text>
              <HStack gap={4} vAlign="end" wrap="wrap">
                <NumberInput
                  label="Advance tax already paid for these swaps"
                  value={paid}
                  onChange={(v) => setPaid(v)}
                  min={0}
                  step={null}
                  units="₹"
                  placeholder="0"
                  width={320}
                  hasClear
                />
                <Text weight="semibold" hasTabularNumbers>
                  {advanceTaxLeft(nextInstalment, paid ?? 0) > 0
                    ? `${inr(advanceTaxLeft(nextInstalment, paid ?? 0))} still to pay by ${niceDate(nextInstalment.due)}`
                    : `Nothing more to pay by ${niceDate(nextInstalment.due)}`}
                </Text>
              </HStack>
            </VStack>
          </Banner>
        )}

        {soldToday && holdings && !estimating && soldToday.valueInr >= DUST_INR && <SoldToday result={soldToday} data={holdings} taxSoFar={t.totalTaxInr} usdInr={usdInrNow} />}

        {report.unknownCost.length > 0 && !estimating && (
          <FoldBanner
            status={stillUnknown > 0 ? "warning" : "info"}
            title={
              kinds.length > 1
                ? `${report.unknownCost.length} tokens came in without a purchase we can see: ${kinds.join(", ")}`
                : stillUnknown > 0
                  ? `We don't know what you paid for ${stillUnknown === 1 ? "one token" : `${stillUnknown} tokens`}`
                  : manualCount > 0
                    ? `You entered what you paid for ${manualCount === 1 ? "one token" : `${manualCount} tokens`}`
                    : `Purchase prices estimated for ${report.unknownCost.length === 1 ? "one token" : `${report.unknownCost.length} tokens`}`
            }
            // One line until opened: the explanation, the ₹0-cost switch and the price boxes are inside.
          >
            <VStack gap={4} padding={4}>
              {/* Two short lines first, so the first price box is near the top on a phone; the why is one tap away. */}
              <VStack gap={1}>
                <Text color="secondary">
                  {estimatedCount > 0 && stillUnknown > 0
                    ? "Most are estimated from market prices; the ones marked “No price” count at ₹0 cost."
                    : estimatedCount > 0
                      ? "What you paid for them is estimated from market prices."
                      : stillUnknown > 0
                        ? "No market price was found for them, so they count at ₹0 cost."
                        : "They use the prices you typed."}
                </Text>
                <Text color="secondary">Know what you paid? Type it and press Apply.</Text>
                <Disclosure label="Why?">
                  {[
                    "These came into the wallet without a swap we can see: bought on an exchange and sent here, or held before the history starts.",
                    estimatedCount > 0
                      ? "Where we could, each one is priced at the market when it arrived, or at the lowest price since your first activity: an estimate, so if you paid less, your real tax is higher."
                      : "",
                    stillUnknown > 0 ? "Counting a token at ₹0 cost makes your tax higher." : "",
                    "Type the total you paid for the tokens sold (or switch to Per token) and press Apply (or Enter): everything updates.",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                </Disclosure>
              </VStack>
              {canUseEstimates && (
                <HStack gap={3} vAlign="center" wrap="wrap">
                  <Button
                    variant="secondary"
                    size="sm"
                    label={usingEstimates ? "Count them at ₹0 cost" : "Use market estimates"}
                    onClick={onToggleEstimates}
                  />
                </HStack>
              )}
              {unknownShown.map((u) => {
                const c = costs[u.mint];
                const unit = units[u.mint] ?? "total";
                const asking = confirm?.mint === u.mint ? confirm.value : null;
                // A per-token price that would make these tokens cost over 100 times their sale is held back and asked about.
                const commit = (v: number | null) => {
                  const value = v ?? 0;
                  if (unit === "token" && value > 0 && looksLikeTotal(value, u.amount, u.considerationInr)) {
                    setConfirm({ mint: u.mint, value });
                    return;
                  }
                  setConfirm(null);
                  setChanged({ mint: u.mint, fromInr: t.totalTaxInr });
                  onCost(u.mint, perTokenFrom(value, unit, u.amount));
                };
                return (
                  <VStack key={u.mint} gap={2}>
                  <HStack gap={4} vAlign="end" wrap="wrap">
                    <VStack gap={0.5} width={260}>
                      <Text weight="semibold">{u.symbol}</Text>
                      <Text type="supporting" color="secondary">
                        {qtyShort(u.amount)} sold for {inr(u.considerationInr)}
                      </Text>
                      <Text type="supporting" color="secondary">
                        {c ? "Your price" : u.source === "estimate" ? "Estimated from market prices" : "No price: counted at ₹0 cost"}
                      </Text>
                    </VStack>
                    <VStack gap={1}>
                      <SegmentedControl
                        label={`Enter what you paid for ${u.symbol} in total or per token`}
                        value={unit}
                        onChange={(v) => {
                          setUnits((m) => ({ ...m, [u.mint]: v as PriceUnit }));
                          setConfirm(null);
                        }}
                        size="sm"
                      >
                        <SegmentedControlItem value="total" label="Total paid" />
                        <SegmentedControlItem value="token" label="Per token" />
                      </SegmentedControl>
                      <NumberInput
                        label={unit === "total" ? `What you paid for these ${qtyShort(u.amount)} ${u.symbol}` : `What you paid per ${u.symbol}`}
                        value={shownValue(c?.inr, unit, u.amount)}
                        onChange={commit}
                        min={0}
                        step={null}
                        units="₹"
                        placeholder="0"
                        width={220}
                        hasClear
                        formatValue={(v) => (v >= 1 ? v.toFixed(2) : v.toPrecision(4))}
                      />
                    </VStack>
                    <Button variant="secondary" label="Apply" aria-label={`Apply the price for ${u.symbol}`} onClick={applyTyped} />
                    {/* What the price did to the tax, where the eye is (the headline may be off screen); read out when it changes. */}
                    <div aria-live="polite" style={{ alignSelf: "center" }}>
                      {changed?.mint === u.mint && (
                        <Text weight="semibold" hasTabularNumbers>
                          {taxChangeText(changed.fromInr, t.totalTaxInr)}
                        </Text>
                      )}
                    </div>
                    {/* The ITR wants a purchase date too; without one that cell stays blank rather than guessed. */}
                    {c && c.inr > 0 && (
                      <DateInput
                        label="Bought on"
                        description="Goes on every line that uses this price."
                        isOptional
                        value={c.acquiredOn as ISODateString | undefined}
                        onChange={(d) => onCostDate(u.mint, d)}
                        max={today as ISODateString}
                        hasClear
                        width={200}
                      />
                    )}
                  </HStack>
                  {asking !== null && (
                    <Card variant="yellow" padding={4}>
                      <VStack gap={2}>
                        <Text weight="semibold">Did you mean the total you paid?</Text>
                        <Text>
                          {price(asking)} per token makes these {qtyShort(u.amount)} {u.symbol} cost {inr(asking * u.amount)}, but they sold for{" "}
                          {inr(u.considerationInr)}. Nothing has changed yet.
                        </Text>
                        <HStack gap={2} wrap="wrap">
                          <Button
                            variant="primary"
                            size="sm"
                            label={`Yes, ${price(asking)} was the total`}
                            onClick={() => {
                              setUnits((m) => ({ ...m, [u.mint]: "total" }));
                              setConfirm(null);
                              setChanged({ mint: u.mint, fromInr: t.totalTaxInr });
                              onCost(u.mint, perTokenFrom(asking, "total", u.amount));
                            }}
                          />
                          <Button
                            variant="secondary"
                            size="sm"
                            label={`No, ${price(asking)} per token`}
                            onClick={() => {
                              setConfirm(null);
                              setChanged({ mint: u.mint, fromInr: t.totalTaxInr });
                              onCost(u.mint, asking);
                            }}
                          />
                        </HStack>
                      </VStack>
                    </Card>
                  )}
                  </VStack>
                );
              })}
              {report.unknownCost.length > 5 && (
                <HStack>
                  <Button
                    variant="ghost"
                    size="sm"
                    label={showAllUnknown ? "Show fewer" : `Show all ${report.unknownCost.length} tokens`}
                    onClick={() => setShowAllUnknown((s) => !s)}
                  />
                </HStack>
              )}
            </VStack>
          </FoldBanner>
        )}

        {checks.length > 0 && (
          // One line until opened, so a newcomer sees the answer first and the data notes on request.
          <FoldBanner status="warning" title={`Things to check about the data (${checks.length})`}>
            <VStack gap={1} padding={4}>
              {checks.map((w) => (
                <Text key={w} type="supporting">
                  {w}
                </Text>
              ))}
            </VStack>
          </FoldBanner>
        )}
      </Part>

      {/* Hidden while prices are looked up: the table and files would carry the ₹0-cost ceiling. */}
      {!noSwaps && !estimating && (
        <>
          {/* Zoom from tokens to sales to the purchase lots each sale used. */}
          <Part
            title="Where the number comes from"
            hint="Open a token to see each time you sold it, and open a sale to see which purchases it used up (oldest first). Every sale links to its Solana transaction."
          >
            {fullTree.length ? (
              <Card padding={0}>
                <TreeTable data={tree} images={images} />
              </Card>
            ) : (
              <Card variant="muted" padding={6}>
                <Text color="secondary">Nothing to report for this year.</Text>
              </Card>
            )}
            {fullTree.length > TOKENS_SHOWN && (
              <HStack>
                <Button
                  variant="secondary"
                  size="sm"
                  label={showAllTokens ? "Show the top tokens only" : `Show all ${fullTree.length} tokens`}
                  onClick={() => setShowAllTokens((s) => !s)}
                />
              </HStack>
            )}
            <Attribution />
          </Part>

          {/* The deliverable. */}
          <Part
            title="Your Schedule VDA"
            hint={`Schedule VDA is the crypto section of your income-tax return (ITR). Yours has ${qty(report.rows.length)} lines, one per sale and the purchase it's matched to.`}
          >
            <Grid columns={{ minWidth: 340, repeat: "fit" }} gap={4}>
              <Card padding={5}>
                <VStack gap={3}>
                  <Heading level={3}>Download</Heading>
                  <Text color="secondary">
                    The ITR file has Schedule VDA&apos;s seven columns exactly as the form lays them out: DD/MM/YYYY dates, whole rupees, and ₹0 income where a sale
                    made a loss (the form&apos;s &ldquo;nil&rdquo;). The detailed file adds the token, amount, how each cost was found and a link to every transaction,
                    for your CA.
                  </Text>
                  <VStack gap={1} className="print:hidden">
                    <Text type="label">Report it as</Text>
                    <SegmentedControl label="Report it as" value={incomeHead} onChange={(v) => onIncomeHead(v as IncomeHead)} size="sm">
                      <SegmentedControlItem value="Capital Gain" label="Capital gains" />
                      <SegmentedControlItem value="Business Income" label="Business income" />
                    </SegmentedControl>
                    <Text type="supporting" color="secondary">
                      Most people report crypto as capital gains. If trading is your business, your CA may file it as business income. The tax is 30% either way.
                    </Text>
                  </VStack>
                  <HStack gap={2} wrap="wrap" className="print:hidden">
                    <Button variant="primary" label="Download for ITR" onClick={() => download(`${fileBase}-itr.csv`, toEfilingCsv(report, incomeHead), "text/csv")} />
                    <Button variant="secondary" label="Detailed CSV" onClick={() => download(`${fileBase}.csv`, toScheduleVdaCsv(report, incomeHead), "text/csv")} />
                    <Button variant="ghost" label="Print / save PDF" onClick={() => window.print()} />
                  </HStack>
                  {undated > 0 && (
                    <Text type="supporting" color="secondary">
                      {undated === 1 ? "One line has" : `${qty(undated)} lines have`} no known purchase date, so that cell is left blank rather than guessed. Type the
                      date next to a price you enter above, or add it before you file.
                    </Text>
                  )}
                  <Text type="supporting" color="secondary">
                    What next? Most people send both files to their CA. Filing yourself? Schedule VDA asks for these same columns, one line per sale
                    {report.rows.length > 100 ? `. With ${qty(report.rows.length)} lines, that's a job for your CA or tax-filing software, not for typing in by hand.` : "."}
                  </Text>
                </VStack>
              </Card>

              <Card padding={5}>
                <VStack gap={3}>
                  <Heading level={3}>Prove the wallet is yours</Heading>
                  <Text color="secondary">
                    A wallet address doesn&apos;t say who owns it. Sign a short message (no fee, moves no funds) and anyone can check on the{" "}
                    <Link href="/verify">Verify page</Link> that the owner produced this exact file. Then, if you like, record the file&apos;s fingerprint (a short code
                    that changes if one character of the file changes) on Solana: a permanent, timestamped proof that costs about ₹0.05 in fees.
                  </Text>
                  {proof ? (
                    <VStack gap={2}>
                      <Card variant="muted" padding={3}>
                        <Text type="code" wordBreak="break-all">
                          {proof.message}
                        </Text>
                      </Card>
                      <Text type="supporting" color="secondary" wordBreak="break-all">
                        Signature: {proof.signature}
                      </Text>
                      {proof.anchorTx && (
                        <Banner
                          status="success"
                          title="Recorded on Solana"
                          description={
                            <Link href={`https://solscan.io/tx/${proof.anchorTx}`} isExternalLink>
                              See the transaction on Solscan
                            </Link>
                          }
                          collapsible={false}
                        />
                      )}
                      <HStack gap={2} wrap="wrap" className="print:hidden">
                        {!proof.anchorTx && canAnchor && (
                          <Button variant="primary" label="Record on Solana" isLoading={anchoring} onClick={onAnchor} />
                        )}
                        <Button
                          variant="secondary"
                          label="Download proof"
                          onClick={() => download(`${fileBase}-proof.json`, JSON.stringify(proof, null, 2), "application/json")}
                        />
                      </HStack>
                    </VStack>
                  ) : isSample ? (
                    <VStack gap={2} className="print:hidden">
                      <Text type="supporting" color="secondary">
                        This is a sample wallet, so only its owner can sign for it. See what a signed report looks like when someone checks it:
                      </Text>
                      <HStack>
                        <Button variant="secondary" label="Check a real signed report" href="/verify?sample=1" />
                      </HStack>
                    </VStack>
                  ) : (
                    <VStack gap={2} className="print:hidden">
                      {signStatus.length > 1 && (
                        <Text type="supporting" color="secondary">
                          This report covers {signStatus.length} wallets, so each one signs. Your wallet shows one account at a time: switch to the next account
                          there, connect it above, then sign.
                        </Text>
                      )}
                      {signStatus.map((s) => (
                        <HStack key={s.address} gap={2} vAlign="center" wrap="wrap">
                          {signStatus.length > 1 && <Text hasTabularNumbers>{shortAddr(s.address)}</Text>}
                          {s.signed ? (
                            <Badge variant="success" label="Signed" />
                          ) : (
                            <Button
                              variant={signStatus.length > 1 ? "secondary" : "primary"}
                              size={signStatus.length > 1 ? "sm" : undefined}
                              label={s.walletName ? `Sign with ${s.walletName}` : "Connect this wallet above to sign"}
                              isDisabled={!s.walletName}
                              onClick={() => onSign(s.address)}
                            />
                          )}
                        </HStack>
                      ))}
                      {signStatus.some((s) => !s.walletName && !s.signed) && (
                        <Text type="supporting" color="secondary">
                          Signing needs the wallet extension (Phantom, Solflare or Backpack) for the {signStatus.length > 1 ? "addresses" : "address"} in this
                          report. The report itself works without it.
                        </Text>
                      )}
                    </VStack>
                  )}
                  {error && <Banner status="error" title={error} collapsible={false} />}
                </VStack>
              </Card>
            </Grid>
            <Text type="supporting" color="secondary">
              Covers swaps in Solana trading apps (Jupiter, Raydium, Orca, Meteora, Pump and others) as recorded by Coingecko. Not covered: exchange trades, tokens
              sent to other people (payments, gifts), staking rewards, airdrops as income, NFT sales, SOL spent on network fees, and the surcharge on very high
              incomes. Not tax advice; check your return with a chartered accountant.
            </Text>
          </Part>
        </>
      )}
    </>
  );
}

// Named for a screen reader as well as seen: "SOL swap on 1 Jun 2026 on Solscan", with the visible word kept in the name.
const swapLink = (n: TreeNode) => (
  <Link href={`https://solscan.io/tx/${n.txHash}`} isExternalLink aria-label={`${n.symbol} swap on ${niceDate(n.transferredOn!)} on Solscan (opens in new tab)`}>
    Swap
  </Link>
);

/**
 * The token's logo from Coingecko (credited under the table), or its first letter in a grey circle when there's none or
 * it doesn't load, so every row lines up. Decorative: the symbol is right beside it.
 */
function TokenLogo({ src, symbol }: { src?: string; symbol: string }) {
  const [failed, setFailed] = useState(false);
  const box = { width: 20, height: 20, borderRadius: 10, flexShrink: 0 } as const;
  if (!src || failed)
    return (
      <span aria-hidden style={{ ...box, display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 11, fontWeight: 600, background: "rgba(127,127,127,0.18)" }}>
        {symbol.slice(0, 1).toUpperCase()}
      </span>
    );
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" width={20} height={20} loading="lazy" onError={() => setFailed(true)} style={box} />;
}

/** What the breakdown's expand buttons are called: "Expand SOL", "Expand SOL sale on 1 Jun 2026". */
const rowLabel = (n: TreeNode) => (n.level === "token" ? n.symbol : n.level === "sale" ? `${n.symbol} sale on ${niceDate(n.transferredOn!)}` : n.label);

/**
 * The breakdown's columns. A phone gets three: what was sold (with the Solscan link under the date),
 * what it sold for and the taxable part, in short amounts; seven columns cut every label to a few letters.
 */
function columnsFor(narrow: boolean, images: Record<string, string>) {
  const money = narrow ? inrShort : inr;
  const lines = narrow ? 2 : 1;
  const label = {
    key: "label",
    header: narrow ? "Token › sale" : "Token › sale › purchase",
    width: proportional(1),
    renderCell: (n: TreeNode) =>
      n.level === "token" ? (
        <VStack gap={0.5}>
          <HStack gap={2} vAlign="center">
            <TokenLogo src={images[n.mint]} symbol={n.symbol} />
            <Text weight="semibold" maxLines={1}>
              {n.label}
            </Text>
          </HStack>
          <HStack gap={1} vAlign="center" wrap="wrap">
            <Text type="supporting" color="secondary">
              {n.sales} {n.sales === 1 ? "sale" : "sales"}
            </Text>
            {n.unknownCost && <Badge variant="warning" label="cost unknown" />}
          </HStack>
        </VStack>
      ) : n.level === "sale" ? (
        <VStack gap={0.5}>
          <HStack gap={2} vAlign="center" wrap="wrap">
            <Text maxLines={lines}>Sold {niceDate(n.transferredOn!)}</Text>
            {narrow && n.txHash && swapLink(n)}
            {/* Flags on the same line, so a flagged sale is no taller than its neighbours. */}
            {n.flags?.includes("repriced") && <Badge variant="info" label="price checked" />}
            {n.flags?.includes("anomalous") && <Badge variant="warning" label="unusual price" />}
            {n.flags?.includes("onchain") && <Badge variant="success" label="checked on-chain" />}
          </HStack>
          {/* A phone has no Cost column: the cost goes under the sale, so sold-for minus cost can still be checked. */}
          {narrow && (
            <Text type="supporting" color="secondary" hasTabularNumbers>
              cost {inrShort(n.costInr)}
            </Text>
          )}
        </VStack>
      ) : (
        <VStack gap={0.5}>
          <Text color="secondary" maxLines={lines}>
            {n.acquiredOn ? `Bought ${niceDate(n.acquiredOn)}` : n.label}
          </Text>
          {narrow && (
            <Text type="supporting" color="secondary" hasTabularNumbers>
              cost {n.unknownCost ? "₹0 (?)" : inrShort(n.costInr)}
            </Text>
          )}
        </VStack>
      ),
  };
  const amount = {
    key: "amount",
    header: "Amount",
    width: pixel(90),
    align: "end" as const,
    renderCell: (n: TreeNode) => (
      <Text hasTabularNumbers hasTruncateTooltip>
        {qtyShort(n.amount)}
      </Text>
    ),
  };
  const soldFor = {
    key: "considerationInr",
    header: "Sold for",
    width: pixel(narrow ? 80 : 110),
    align: "end" as const,
    renderCell: (n: TreeNode) => <Text hasTabularNumbers>{money(n.considerationInr)}</Text>,
  };
  const cost = {
    key: "costInr",
    header: "Cost",
    width: pixel(110),
    align: "end" as const,
    renderCell: (n: TreeNode) => (
      <Text hasTabularNumbers color={n.unknownCost && n.level !== "token" ? "secondary" : undefined}>
        {n.unknownCost && n.level === "lot" ? "₹0 (?)" : inr(n.costInr)}
      </Text>
    ),
  };
  const taxable = {
    key: "incomeInr",
    header: "Taxable",
    width: pixel(narrow ? 80 : 110),
    align: "end" as const,
    renderCell: (n: TreeNode) => (
      <Text hasTabularNumbers weight="semibold" color={n.incomeInr > 0 ? "primary" : "secondary"}>
        {money(n.incomeInr)}
      </Text>
    ),
  };
  const loss = {
    key: "lossInr",
    header: "Ignored loss",
    width: pixel(100),
    align: "end" as const,
    renderCell: (n: TreeNode) => (
      <Text hasTabularNumbers color="secondary">
        {n.lossInr < 0 ? inr(-n.lossInr) : "–"}
      </Text>
    ),
  };
  const onSolana = {
    key: "txHash",
    header: "On Solana",
    width: pixel(90),
    renderCell: (n: TreeNode) =>
      n.level === "sale" && n.txHash ? (
        swapLink(n)
      ) : n.level === "token" ? (
        <Link href={`https://solscan.io/token/${n.mint}`} isExternalLink color="secondary" aria-label={`${n.symbol} token on Solscan (opens in new tab)`}>
          Token
        </Link>
      ) : null,
  };
  return narrow ? [label, soldFor, taxable] : [label, amount, soldFor, cost, taxable, loss, onSolana];
}

function TreeTable({ data, images }: { data: TreeNode[]; images: Record<string, string> }) {
  const narrow = useMediaQuery("(max-width: 639px)");
  const columns = useMemo(() => columnsFor(narrow, images), [narrow, images]);
  const { visibleData, treeConfig } = useTableTreeState<TreeNode>({ data, idKey: "id" });
  const tree = useTableTreeData({ ...treeConfig, hasExpandAllControl: true, getRowLabel: rowLabel });
  return <Table data={visibleData} columns={columns} idKey="id" hasHover density="compact" plugins={{ tree }} />;
}
