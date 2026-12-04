"use client";

import { useMemo, useState } from "react";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Grid } from "@astryxdesign/core/Grid";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Button } from "@astryxdesign/core/Button";
import { Banner } from "@astryxdesign/core/Banner";
import { Badge } from "@astryxdesign/core/Badge";
import { Link } from "@astryxdesign/core/Link";
import { NumberInput } from "@astryxdesign/core/NumberInput";
import { Table, useTableTreeData, useTableTreeState, proportional, pixel } from "@astryxdesign/core/Table";
import { advanceTaxSchedule, fyOf, toEfilingCsv, toScheduleVdaCsv, type TaxReport } from "@/lib/tax";
import { buildTree, type TreeNode } from "@/lib/tree";
import { inr, niceDate, qty, qtyShort, shortAddr } from "@/lib/format";
import type { Proof } from "@/lib/proof";
import { DUST_INR, ifSoldToday, type HoldingsData, type IfSoldToday } from "@/lib/holdings";
import { CREDIT_URL } from "@/lib/credit";
import { SAMPLE_WALLETS } from "@/lib/samples";
import type { CostEntry } from "./ReportApp";
import Waiting from "./Waiting";

interface Props {
  report: TaxReport;
  wallets: string[];
  warnings: string[];
  coveredTo: string;
  costs: Record<string, CostEntry>;
  onCost: (mint: string, value: number) => void;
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
  /** what the wallets hold now, at today's prices (current year only; null until loaded) */
  holdings: HoldingsData | null;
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
    Data provided by{" "}
    <Link href={CREDIT_URL} isExternalLink>
      Coingecko
    </Link>
  </Text>
);

/** One level of the zoom: a numbered heading that says what this level shows. */
function Level({ n, title, hint, children }: { n: number; title: string; hint: string; children: React.ReactNode }) {
  return (
    <VStack gap={4}>
      <VStack gap={1}>
        <HStack gap={2} vAlign="center">
          <Badge variant="neutral" label={`Level ${n}`} />
          <Heading level={2}>{title}</Heading>
        </HStack>
        <Text color="secondary">{hint}</Text>
      </VStack>
      {children}
    </VStack>
  );
}

/** "If you sold everything you hold today": live prices against the purchases not yet sold. */
function SoldToday({ result, data, taxSoFar }: { result: IfSoldToday; data: HoldingsData; taxSoFar: number }) {
  const top = result.holdings.filter((h) => h.valueInr >= DUST_INR).slice(0, 5);
  const counted = result.holdings.filter((h) => h.valueInr >= DUST_INR).length || result.holdings.length;
  const at = new Date(data.pricedAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
  // Tokens that arrived without a swap we can see count at ₹0 cost, so the extra tax is a ceiling, not an estimate.
  const untraced = result.incomeFromUnknownCostInr > 0;
  return (
    <Card padding={6} elevation="low">
      <VStack gap={4}>
        <VStack gap={1}>
          <Text size="lg" weight="semibold">
            If you sold everything you hold today
          </Text>
          <Text color="secondary">
            {result.extraTaxInr > 0
              ? `At today's prices (${at}) ${counted === 1 ? "the token you hold is" : `the ${counted} tokens you hold are`} worth ${inr(result.valueInr)}. ${counted === 1 ? "Selling it" : "Selling them all"} now would add ${untraced ? "up to" : "about"} ${inr(result.extraTaxInr)} to this year's tax: 30% of ${inr(result.incomeInr)} in gains, plus the 4% cess.`
              : `At today's prices (${at}) what you hold is worth ${inr(result.valueInr)}, less than you paid for it, so selling it all now would add no tax. The losses can't lower the tax you already owe.`}
          </Text>
          {result.extraTaxInr > 0 && untraced && (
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
            <Tile label="This year's tax, then" value={inr(taxSoFar + result.extraTaxInr)} note={`Now ${inr(taxSoFar)}`} />
          </Grid>
        )}
        {top.some((h) => h.incomeInr > 0) && (
          <VStack gap={1}>
            {top
              .filter((h) => h.incomeInr > 0)
              .map((h) => (
                <HStack key={h.mint} gap={2} wrap="wrap">
                  <Text weight="semibold">{h.symbol}</Text>
                  <Text color="secondary" hasTabularNumbers>
                    worth {inr(h.valueInr)} · gain {inr(h.incomeInr)} · {inr(Math.round(h.incomeInr * 0.3 * 1.04))} more tax
                  </Text>
                </HStack>
              ))}
          </VStack>
        )}
        <Text type="supporting" color="secondary">
          Each token is matched against your oldest purchases not yet sold, as a real sale would be. Losses on one purchase can&apos;t lower the tax on another.
          {data.unpricedCount > 0 && ` ${data.unpricedCount} token${data.unpricedCount === 1 ? " has" : "s have"} no market price and ${data.unpricedCount === 1 ? "is" : "are"} left out.`}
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

/**
 * Share the answer as a link that X, WhatsApp and Telegram show as a card. The server works the
 * number out again and signs it, so a shared card can't be edited into a different figure.
 */
function ShareRow({ wallet, fy, typedPrices }: { wallet: string; fy: string; typedPrices: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  async function prepare(): Promise<{ url: string; text: string }> {
    const res = await fetch(`/api/share?${new URLSearchParams({ wallet, fy })}`);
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
          Shows your tax as a card, with your wallet address.{typedPrices ? " It uses market estimates, not the prices you typed." : ""}
        </Text>
      </HStack>
      {error && <Banner status="error" title={error} collapsible={false} />}
    </VStack>
  );
}

export default function Results({
  report,
  wallets,
  warnings,
  coveredTo,
  costs,
  onCost,
  estimating,
  since,
  earlier,
  onPickFy,
  usingEstimates,
  canUseEstimates,
  onToggleEstimates,
  strictTaxInr,
  holdings,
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
  // Advance tax applies once the year's total tax reaches ₹10,000.
  const nextInstalment = isCurrentYear && t.totalTaxInr >= 10_000 ? advanceTaxSchedule(report.fy, t.totalTaxInr).find((i) => i.due >= today) : undefined;
  const assumedTax = t.incomeFromUnknownCostInr * 0.3 * 1.04;
  const estimatedTax = t.incomeFromEstimatedCostInr * 0.3 * 1.04;
  const confirmedTax = Math.max(0, t.totalTaxInr - assumedTax - estimatedTax);
  const stillUnknown = report.unknownCost.filter((u) => u.source === "unknown").length;
  const estimatedCount = report.unknownCost.filter((u) => u.source === "estimate").length;
  // Tokens still counted as free first: those are the ones worth typing a price for.
  const needsPrice = [...report.unknownCost].sort((a, b) => Number(b.source === "unknown") - Number(a.source === "unknown"));
  const fileBase = `schedule-vda-fy${report.fy}-${wallets.map(shortAddr).join("-").replace(/…/g, "")}`;
  // No swaps at all in the year (priced or not): nothing to break down, file or share.
  const noSwaps = report.swapsInYear === 0 && report.unpriced.length === 0;
  // Only a sample wallet's owner could sign for it, so point at a real signed report instead.
  const isSample = wallets.every((w) => SAMPLE_WALLETS.has(w));

  const [showAllUnknown, setShowAllUnknown] = useState(false);
  const unknownShown = showAllUnknown ? needsPrice : needsPrice.slice(0, 5);

  const soldToday = useMemo(
    () => (holdings && isCurrentYear ? ifSoldToday(report.openLots, holdings.balances, holdings.usdPrices, usdInrNow, holdings.symbols) : null),
    [holdings, isCurrentYear, report.openLots, usdInrNow],
  );

  const [showAllTokens, setShowAllTokens] = useState(false);
  const fullTree = useMemo(() => buildTree(report), [report]);
  const tree = showAllTokens ? fullTree : fullTree.slice(0, TOKENS_SHOWN);

  return (
    <>
      {/* Level 1: the answer, as a person would ask it. */}
      <Level n={1} title="Your answer" hint={`FY ${report.fy} · ${wallets.map(shortAddr).join(", ")} · ${qty(report.swapsInYear)} swaps${isCurrentYear ? ` up to ${niceDate(coveredTo)}` : ""}`}>
        <Card padding={6} elevation="low">
          <VStack gap={5}>
            {t.totalTaxInr > 0 && estimating ? (
              // Until estimates arrive, tokens with no visible purchase count as free, so this is only a ceiling.
              <VStack gap={2}>
                <Heading level={3} type="display-2">
                  Working out what you paid…
                </Heading>
                <Text type="large" color="secondary">
                  Some tokens came into this wallet without a swap we can see. Counting them at ₹0 cost, the tax would be at most {inr(t.totalTaxInr)}. We&apos;re looking
                  up market prices to get the real figure; busy wallets take up to a minute.
                </Text>
                <Waiting label="Looking up prices…" since={since} />
              </VStack>
            ) : t.totalTaxInr > 0 ? (
              <VStack gap={2}>
                <Heading level={3} type="display-2">
                  You owe about {inr(t.totalTaxInr)}
                </Heading>
                <Text type="large" color="secondary">
                  That is 30% of {inr(t.incomeInr)} in taxable gains, plus a 4% cess (a small extra tax on the tax) of {inr(t.cessInr)}.
                </Text>
                {(assumedTax >= 1 || estimatedTax >= 1) && (
                  <HStack gap={2} wrap="wrap">
                    <Badge variant="success" label={`${inr(confirmedTax)} certain`} />
                    {estimatedTax >= 1 && <Badge variant="info" label={`${inr(estimatedTax)} from estimated purchase prices`} />}
                    {assumedTax >= 1 && <Badge variant="warning" label={`${inr(assumedTax)} from tokens counted at ₹0 cost`} />}
                  </HStack>
                )}
                {usingEstimates && strictTaxInr > t.totalTaxInr + 1 && (
                  <Text color="secondary">
                    Counting every token we can&apos;t trace at ₹0 cost, the strictest reading, it would be {inr(strictTaxInr)}.
                  </Text>
                )}
              </VStack>
            ) : noSwaps ? (
              // Nothing to report: say why, and where else to look, instead of a page of ₹0.
              <VStack gap={3}>
                <Heading level={3} type="display-2">
                  No swaps in FY {report.fy}
                </Heading>
                <Text type="large" color="secondary">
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
                <Text type="large" color="secondary">
                  None of your swaps this year made a gain. They still go in Schedule VDA, with income of ₹0.
                </Text>
              </VStack>
            )}
            {!noSwaps && (
              <Grid columns={{ minWidth: 170, repeat: "fit" }} gap={3}>
                <Tile label="Tax to pay (30% + 4%)" value={inr(t.totalTaxInr)} tone="accent" />
                <Tile label="Taxable gains" value={inr(t.incomeInr)} note="Sum of every sale that made money" />
                <Tile label="Total sale value" value={inr(t.considerationInr)} note={`What you paid: ${inr(t.costInr)}`} />
                <Tile label="Losses the law ignores" value={inr(-t.ignoredLossInr)} tone={t.ignoredLossInr < 0 ? "warning" : undefined} note="They can't lower your tax" />
              </Grid>
            )}
            <Attribution />
            {wallets.length === 1 && !estimating && !noSwaps && <ShareRow wallet={wallets[0]} fy={report.fy} typedPrices={Object.keys(costs).length > 0} />}
          </VStack>
        </Card>

        {/* While estimates load, the figures below would still count every untraced token at ₹0 and say
            it had "no price", which isn't known yet. Wait for the real figures. */}
        {nextInstalment && t.totalTaxInr > 0 && !estimating && (
          <Banner
            status="info"
            title={`Advance tax: next instalment due ${niceDate(nextInstalment.due)}`}
            description={`If your total tax for the year is ₹10,000 or more, you pay it in instalments. By ${niceDate(nextInstalment.due)}, ${Math.round(
              nextInstalment.share * 100,
            )}% of the year's tax should be paid. For these swaps alone that is ${inr(nextInstalment.cumulativeInr)}, less anything you've already paid.`}
            collapsible={false}
          />
        )}

        {soldToday && holdings && !estimating && soldToday.valueInr >= DUST_INR && <SoldToday result={soldToday} data={holdings} taxSoFar={t.totalTaxInr} />}

        {report.unknownCost.length > 0 && !estimating && (
          <Banner
            status={stillUnknown > 0 ? "warning" : "info"}
            title={
              stillUnknown > 0 && estimatedCount > 0
                ? `${report.unknownCost.length} tokens came in without a purchase we can see: ${estimatedCount} estimated, ${stillUnknown} counted at ₹0 cost`
                : stillUnknown > 0
                  ? `We don't know what you paid for ${stillUnknown === 1 ? "one token" : `${stillUnknown} tokens`}`
                  : `Purchase prices estimated for ${report.unknownCost.length === 1 ? "one token" : `${report.unknownCost.length} tokens`}`
            }
            description={[
              "These came into the wallet without a swap we can see: bought on an exchange and sent here, or held before the history starts.",
              estimatedCount > 0
                ? "Where we could, each one is priced at the market on the day it arrived, or at the lowest price since your first activity, so your tax is never understated."
                : "",
              stillUnknown > 0 ? "The ones marked \"No price\" had no market price we could find, so they count at ₹0 cost, which makes your tax higher." : "",
              "Know what you really paid? Type it in per token and everything updates.",
            ]
              .filter(Boolean)
              .join(" ")}
            collapsible={{ defaultIsOpen: true }}
          >
            <VStack gap={4} padding={4}>
              {canUseEstimates && (
                <HStack gap={3} vAlign="center" wrap="wrap">
                  <Button
                    variant="secondary"
                    size="sm"
                    label={usingEstimates ? "Count them at ₹0 cost instead (strictest)" : "Use market estimates"}
                    onClick={onToggleEstimates}
                  />
                </HStack>
              )}
              {unknownShown.map((u) => {
                const c = costs[u.mint];
                return (
                  <HStack key={u.mint} gap={4} vAlign="end" wrap="wrap">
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
                      <NumberInput
                        label={`What you paid per ${u.symbol}`}
                        value={c?.inr ?? null}
                        onChange={(v) => onCost(u.mint, v ?? 0)}
                        min={0}
                        step={null}
                        units="₹"
                        placeholder="0"
                        width={220}
                        hasClear
                        formatValue={(v) => (v >= 1 ? v.toFixed(2) : v.toPrecision(4))}
                      />
                    </VStack>
                  </HStack>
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
          </Banner>
        )}

        {t.ignoredLossInr < 0 && !estimating && (
          <Banner
            status="info"
            title="Why your losses don't lower the bill"
            description={`Indian law taxes each crypto gain on its own. A loss on one swap can't be set against a gain on another, not even on the same coin, and it can't be carried to next year. If losses could count, your taxable gain would be ${inr(
              Math.max(0, t.incomeInr + t.ignoredLossInr),
            )} instead of ${inr(t.incomeInr)}.`}
            collapsible={false}
          />
        )}

        {(warnings.length > 0 || report.unpriced.length > 0) && (
          <Banner
            status="warning"
            title="Things to check"
            description={
              <VStack gap={1}>
                {[
                  ...warnings,
                  ...(report.unpriced.length
                    ? [
                        `${qty(report.unpriced.length)} ${report.unpriced.length === 1 ? "swap" : "swaps"} had no price for either token and ${report.unpriced.length === 1 ? "was" : "were"} left out; usually dust or spam tokens.`,
                      ]
                    : []),
                ].map((w) => (
                  <Text key={w} type="supporting">
                    {w}
                  </Text>
                ))}
              </VStack>
            }
            collapsible={false}
          />
        )}
      </Level>

      {!noSwaps && (
        <>
          {/* Levels 2-4: zoom from tokens to sales to the purchase lots each sale used. */}
          <Level
            n={2}
            title="Where the number comes from"
            hint="Open a token to see each time you sold it, and open a sale to see which purchases it used up (oldest first). Every sale links to its Solana transaction."
          >
            {fullTree.length ? (
              <Card padding={0}>
                <TreeTable data={tree} />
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
          </Level>

          {/* The deliverable. */}
          <Level
            n={3}
            title="Your Schedule VDA"
            hint={`Schedule VDA is the crypto section of your income-tax return (ITR). Yours has ${qty(report.rows.length)} lines, one per sale and the purchase it's matched to.`}
          >
            <Grid columns={{ minWidth: 340, repeat: "fit" }} gap={4}>
              <Card padding={5}>
                <VStack gap={3}>
                  <Heading level={3}>Download</Heading>
                  <Text color="secondary">
                    The ITR file has Schedule VDA&apos;s seven columns exactly as the form lays them out (DD/MM/YYYY dates, whole rupees, nil for a loss), ready to copy
                    into the return. The detailed file adds the token, amount, how each cost was found and a link to every transaction, for your CA.
                  </Text>
                  <HStack gap={2} wrap="wrap" className="print:hidden">
                    <Button variant="primary" label="Download for ITR" onClick={() => download(`${fileBase}-itr.csv`, toEfilingCsv(report), "text/csv")} />
                    <Button variant="secondary" label="Detailed CSV" onClick={() => download(`${fileBase}.csv`, toScheduleVdaCsv(report), "text/csv")} />
                    <Button variant="ghost" label="Print / save PDF" onClick={() => window.print()} />
                  </HStack>
                  {report.rows.some((r) => !r.acquiredOn) && (
                    <Text type="supporting" color="secondary">
                      Lines with no known purchase date have that cell left blank. Estimate or enter the missing prices above to fill them.
                    </Text>
                  )}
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
              Covers swaps in Solana trading apps (Jupiter, Raydium, Orca, Meteora, Pump and others) as recorded by Coingecko. Not covered: exchange trades,
              transfers, staking rewards, airdrops, NFT sales and surcharge for very high incomes. Not tax advice; check your return with a chartered accountant.
            </Text>
          </Level>
        </>
      )}
    </>
  );
}

const columns = [
  {
    key: "label",
    header: "Token › sale › purchase",
    width: proportional(1),
    renderCell: (n: TreeNode) =>
      n.level === "token" ? (
        <VStack gap={0.5}>
          <Text weight="semibold" maxLines={1}>
            {n.label}
          </Text>
          <HStack gap={1} vAlign="center">
            <Text type="supporting" color="secondary">
              {n.sales} {n.sales === 1 ? "sale" : "sales"}
            </Text>
            {n.unknownCost && <Badge variant="warning" label="cost unknown" />}
          </HStack>
        </VStack>
      ) : n.level === "sale" ? (
        <VStack gap={0.5}>
          <Text maxLines={1}>Sold {niceDate(n.transferredOn!)}</Text>
          {n.flags?.includes("repriced") && <Badge variant="info" label="price checked" />}
          {n.flags?.includes("anomalous") && <Badge variant="warning" label="unusual price" />}
          {n.flags?.includes("onchain") && <Badge variant="success" label="checked on-chain" />}
        </VStack>
      ) : (
        <Text color="secondary" maxLines={1}>
          {n.acquiredOn ? `Bought ${niceDate(n.acquiredOn)}` : n.label}
        </Text>
      ),
  },
  {
    key: "amount",
    header: "Amount",
    width: pixel(90),
    align: "end" as const,
    renderCell: (n: TreeNode) => (
      <Text hasTabularNumbers hasTruncateTooltip>
        {qtyShort(n.amount)}
      </Text>
    ),
  },
  {
    key: "considerationInr",
    header: "Sold for",
    width: pixel(110),
    align: "end" as const,
    renderCell: (n: TreeNode) => <Text hasTabularNumbers>{inr(n.considerationInr)}</Text>,
  },
  {
    key: "costInr",
    header: "Cost",
    width: pixel(110),
    align: "end" as const,
    renderCell: (n: TreeNode) => (
      <Text hasTabularNumbers color={n.unknownCost && n.level !== "token" ? "secondary" : undefined}>
        {n.unknownCost && n.level === "lot" ? "₹0 (?)" : inr(n.costInr)}
      </Text>
    ),
  },
  {
    key: "incomeInr",
    header: "Taxable",
    width: pixel(110),
    align: "end" as const,
    renderCell: (n: TreeNode) => (
      <Text hasTabularNumbers weight="semibold" color={n.incomeInr > 0 ? "primary" : "secondary"}>
        {inr(n.incomeInr)}
      </Text>
    ),
  },
  {
    key: "lossInr",
    header: "Ignored loss",
    width: pixel(100),
    align: "end" as const,
    renderCell: (n: TreeNode) => (
      <Text hasTabularNumbers color="secondary">
        {n.lossInr < 0 ? inr(-n.lossInr) : "–"}
      </Text>
    ),
  },
  {
    key: "txHash",
    header: "On Solana",
    width: pixel(90),
    renderCell: (n: TreeNode) =>
      n.level === "sale" && n.txHash ? (
        <Link href={`https://solscan.io/tx/${n.txHash}`} isExternalLink>
          Swap
        </Link>
      ) : n.level === "token" ? (
        <Link href={`https://solscan.io/token/${n.mint}`} isExternalLink color="secondary">
          Token
        </Link>
      ) : null,
  },
];

function TreeTable({ data }: { data: TreeNode[] }) {
  const { visibleData, treeConfig } = useTableTreeState<TreeNode>({ data, idKey: "id" });
  const tree = useTableTreeData({ ...treeConfig, hasExpandAllControl: true });
  return <Table data={visibleData} columns={columns} idKey="id" hasHover density="compact" plugins={{ tree }} />;
}
