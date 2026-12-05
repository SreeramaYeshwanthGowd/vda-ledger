"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import bs58 from "bs58";
import { Grid } from "@astryxdesign/core/Grid";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Button } from "@astryxdesign/core/Button";
import { TextInput } from "@astryxdesign/core/TextInput";
import { Selector } from "@astryxdesign/core/Selector";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { Banner } from "@astryxdesign/core/Banner";
import { Divider } from "@astryxdesign/core/Divider";
import type { HoldingsData } from "@/lib/holdings";
import { computeReport, estimateInputs, fyBounds, fyError, fyOf, istDate, previousFy, rateAt, swapsInFy, withoutSwapTransfers, toEfilingCsv, toScheduleVdaCsv, untracedCostAt, type Estimates, type IncomeHead, type ManualCost, type RateSeries, type Swap, type TaxReport } from "@/lib/tax";
import { fyOptions, istTime, niceDate, shortAddr } from "@/lib/format";
import { canSendTransactions, connect, sendMemo, signMessage, useSolanaWallets, type SolWallet } from "@/lib/wallet";
import { anchorMemo } from "@/lib/anchor";
import { addressProblem } from "@/lib/address";
import { SAMPLES } from "@/lib/samples";
import { proofMessage, sha256Hex, type Proof, type Signer } from "@/lib/proof";
import Results from "./Results";
import OpenInWallet from "./OpenInWallet";
import Waiting from "./Waiting";

interface ApiData {
  fy: string;
  wallets: string[];
  from: string;
  to: string;
  swaps: Swap[];
  rates: RateSeries;
  warnings: string[];
  images?: Record<string, string>;
  generatedAt: string;
}

type Connected = { wallet: SolWallet; address: string; account: Awaited<ReturnType<typeof connect>>["account"] };

/** A purchase price the user typed, or one estimated for them. */
export interface CostEntry {
  inr: number;
  kind: "user" | "estimate";
  acquiredOn?: string;
  note?: string;
}


// Today's financial year, read on the client only (the page is prerendered at build time).
const noop = () => () => {};
const useCurrentFy = () => useSyncExternalStore(noop, () => fyOf(new Date()), () => "");

export default function ReportApp() {
  const available = useSolanaWallets();
  const currentFy = useCurrentFy();
  const years = currentFy ? fyOptions(currentFy, 3) : [];
  // Accounts connected so far. Wallets share one account at a time, so a second account means
  // switching to it in the extension and connecting again.
  const [connected, setConnected] = useState<Connected[]>([]);
  const [addresses, setAddresses] = useState<string[]>([""]);
  // What's wrong with each address box, shown on the box itself ("" or missing: nothing).
  const [fieldErrors, setFieldErrors] = useState<Record<number, string>>({});
  const [pickedFy, setFy] = useState("");
  const fy = pickedFy || currentFy;
  const [history, setHistory] = useState("1");
  const [loading, setLoading] = useState(false);
  // The run in progress: whose swaps, from which day, and since when, so the wait can be explained.
  const [pending, setPending] = useState<{ wallets: string[]; fromDay: string; since: number } | null>(null);
  const [error, setError] = useState("");
  // After a report arrives the form folds into one line, so the answer comes first; "Change wallet or year" opens it again.
  const [formOpen, setFormOpen] = useState(true);
  const [data, setData] = useState<ApiData | null>(null);
  const [costs, setCosts] = useState<Record<string, CostEntry>>({});
  // Market evidence for tokens with no purchase in the history; fetched right after each report.
  const [estimates, setEstimates] = useState<Estimates | null>(null);
  const [estimating, setEstimating] = useState(false);
  const [useEstimates, setUseEstimates] = useState(true);
  // Tagged with the report it belongs to, so a slow answer for an earlier report is never shown.
  const [holdings, setHoldings] = useState<{ forReport: string; data: HoldingsData } | null>(null);
  // Capital gain or business income: written into both files, so it's part of what gets signed.
  const [incomeHead, setIncomeHead] = useState<IncomeHead>("Capital Gain");
  // Every wallet in the report signs the same message; the proof is ready once they all have.
  const [signing, setSigning] = useState<{ report: TaxReport; head: IncomeHead; message: string; signers: Signer[]; anchorTx?: string } | null>(null);
  // Opened from a blink result: the moment its report was worked out, and its ITR file's SHA-256 (see the link effect).
  const [recordLink, setRecordLink] = useState<{ asOf: string; sha?: string } | null>(null);
  const [fileSha, setFileSha] = useState<{ report: TaxReport; head: IncomeHead; sha: string } | null>(null);

  const manualCosts: ManualCost[] = useMemo(
    () =>
      Object.entries(costs)
        .filter(([, c]) => c.inr > 0)
        .map(([mint, c]) => ({ mint, inrPerToken: c.inr, kind: c.kind, acquiredOn: c.acquiredOn, note: c.note })),
    [costs],
  );
  const report = useMemo(
    () => (data ? computeReport(data.swaps, data.rates, data.fy, manualCosts, useEstimates ? (estimates ?? undefined) : undefined) : null),
    [data, manualCosts, estimates, useEstimates],
  );
  // The strictest figure: every token with no known purchase counted as free. An upper bound.
  const strictReport = useMemo(() => (data ? computeReport(data.swaps, data.rates, data.fy, manualCosts) : null), [data, manualCosts]);
  // A token held now with no purchase we can see is costed the way the report costs a sale of it: the typed price, the
  // market estimate (when estimates are on), else ₹0.
  const untracedCost = useMemo(
    () => (mint: string, atMs: number) => untracedCostAt(mint, manualCosts, useEstimates ? (estimates ?? undefined) : undefined, atMs),
    [manualCosts, estimates, useEstimates],
  );
  // What a shared card shows: the server works it out from market data alone (estimates, nothing typed here).
  const cardReport = useMemo(() => (data && estimates ? computeReport(data.swaps, data.rates, data.fy, [], estimates) : null), [data, estimates]);
  // The year before, if the history already read shows swaps in it: offered when this year has none.
  const earlier = useMemo(() => {
    if (!data) return null;
    const fy = previousFy(data.fy);
    const swaps = fyError(fy) ? 0 : swapsInFy(data.swaps, fy);
    return swaps ? { fy, swaps } : null;
  }, [data]);
  // A signature covers one exact pair of files; any change to the numbers or the head drops it.
  const current = signing && signing.report === report && signing.head === incomeHead ? signing : null;
  const reportWallets = data?.wallets ?? [];
  const signers = reportWallets.map((a) => current?.signers.find((s) => s.address === a)).filter((s): s is Signer => !!s);
  const proof: Proof | null =
    current && reportWallets.length > 0 && signers.length === reportWallets.length
      ? { message: current.message, ...signers[0], ...(signers.length > 1 ? { signers } : {}), ...(current.anchorTx ? { anchorTx: current.anchorTx } : {}) }
      : null;
  const signStatus = reportWallets.map((address) => ({
    address,
    signed: signers.some((s) => s.address === address),
    walletName: connected.find((c) => c.address === address)?.wallet.name,
  }));

  async function onConnect(w: SolWallet) {
    setError("");
    try {
      const c = await connect(w);
      setConnected((prev) => [...prev.filter((x) => x.address !== c.address), { wallet: w, ...c }]);
      setAddresses((prev) => {
        if (prev.includes(c.address)) return prev;
        const filled = prev.filter(Boolean);
        return filled.length < 3 ? [...filled, c.address] : prev;
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not connect the wallet.");
    }
  }

  // A new report folds the form into one line, so the answer sits just under the top: go there once it has
  // rendered (not on later updates of the same report). The sticky header would cover a scroll to #results.
  const reportId = data?.generatedAt;
  useEffect(() => {
    if (reportId) window.scrollTo({ top: 0, behavior: "smooth" });
  }, [reportId]);
  // While a wallet is read, show what's happening where the answer will appear.
  useEffect(() => {
    if (loading) document.getElementById("working")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [loading]);

  // A link like /?wallet=<address>&fy=2026-27 (the blink's "open the full report") runs the report straight away. With
  // &asof=<ISO>&sha=<hex> (from a finished blink result) the report is rebuilt as it stood then, and its ITR file is
  // checked against that SHA-256: the one "Record on Solana" writes.
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const wallet = p.get("wallet")?.trim();
    if (!wallet) return;
    const linkFy = /^\d{4}-\d{2}$/.test(p.get("fy") ?? "") ? p.get("fy")! : undefined;
    const asOf = p.get("asof") ?? undefined;
    const sha = /^[0-9a-f]{64}$/.test(p.get("sha") ?? "") ? p.get("sha")! : undefined;
    // Deferred so a dev-mode double mount cancels the first one instead of fetching twice.
    const id = setTimeout(() => {
      setAddresses([wallet]);
      if (linkFy) setFy(linkFy);
      if (asOf && linkFy) setRecordLink({ asOf, sha });
      void run([wallet], linkFy, asOf && linkFy ? asOf : undefined);
    }, 0);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The SHA-256 of the ITR file on screen, worked out once the estimates are in (the blink's file includes them).
  useEffect(() => {
    if (!recordLink?.sha || !report || estimating) return;
    let live = true;
    void sha256Hex(toEfilingCsv(report, incomeHead)).then((sha) => live && setFileSha({ report, head: incomeHead, sha }));
    return () => {
      live = false;
    };
  }, [recordLink, report, incomeHead, estimating]);
  const frozenAt = recordLink && data?.to === recordLink.asOf ? recordLink.asOf : null;
  const fileMatches = frozenAt && recordLink?.sha && fileSha?.report === report && fileSha.head === incomeHead ? fileSha.sha === recordLink.sha : null;

  async function run(override?: string[], fyOverride?: string, asOf?: string) {
    const fy = fyOverride || pickedFy || currentFy || fyOf(new Date());
    const typed = override ?? addresses;
    const wallets = typed.map((a) => a.trim()).filter(Boolean);
    // Catch address mistakes on the box itself, before anything is fetched. Empty extra boxes are ignored.
    const problems: Record<number, string> = {};
    typed.forEach((a, i) => {
      const problem = a.trim() || (i === 0 && !wallets.length) ? addressProblem(a) : null;
      if (problem) problems[i] = problem;
    });
    setFieldErrors(problems);
    setError("");
    if (Object.keys(problems).length) return;
    // The server reads from `history` years before the year's start (see loadReportData).
    const fromMs = fyBounds(fy).start.getTime() - Number(history) * 365 * 86_400_000;
    setPending({ wallets, fromDay: istDate(new Date(fromMs).toISOString()), since: Date.now() });
    setLoading(true);
    setData(null);
    setCosts({});
    setEstimates(null);
    setHoldings(null);
    try {
      const q = new URLSearchParams({ wallets: wallets.join(","), fy, history, ...(asOf ? { asof: asOf } : {}) });
      const res = await fetch(`/api/report?${q}`);
      const body: ApiData = await res.json();
      if (!res.ok) throw new Error((body as unknown as { error?: string }).error ?? `Request failed (${res.status})`);
      setData(body);
      setFormOpen(false);
      void fetchEstimates(body);
      if (body.fy === fyOf(new Date())) void fetchHoldings(body);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
      setFormOpen(true);
    } finally {
      setLoading(false);
    }
  }

  /** What the wallets hold now, at today's prices, for "if you sold everything today". Optional: on failure the panel just doesn't show. */
  async function fetchHoldings(d: ApiData) {
    try {
      // Tokens with purchases not yet sold are priced first: they're what "if you sold today" can match (150 at most).
      const first = [...new Set(computeReport(d.swaps, d.rates, d.fy).openLots.map((l) => l.mint))].slice(0, 150);
      const res = await fetch(`/api/holdings?${new URLSearchParams({ wallets: d.wallets.join(","), ...(first.length ? { first: first.join(",") } : {}) })}`);
      if (!res.ok) return;
      setHoldings({ forReport: d.generatedAt, data: await res.json() });
    } catch {
      // Leave the panel out.
    }
  }

  /** Ask for market evidence on every token sold with no purchase in the history (see Estimates in tax.ts). */
  async function fetchEstimates(d: ApiData) {
    const input = estimateInputs(d.swaps, d.rates, d.fy);
    if (!input) return;
    setEstimating(true);
    try {
      const q = new URLSearchParams({ wallets: d.wallets.join(","), mints: input.mints.join(","), from: d.from, to: d.to, first: input.first });
      const res = await fetch(`/api/estimate?${q}`);
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`);
      const lots = withoutSwapTransfers(body.lots as (Estimates["lots"][number] & { txHash: string })[], d.swaps);
      setEstimates({ lots, series: body.series, lows: body.lows, firstActivity: body.firstActivity });
      const failed = Number(body.failedMints) || 0;
      if (failed > 0)
        setData((cur) =>
          cur === d
            ? {
                ...d,
                warnings: [
                  ...d.warnings,
                  `Prices for ${failed} token${failed === 1 ? "" : "s"} couldn't be loaded just now, so ${failed === 1 ? "it counts" : "they count"} at ₹0 cost and your tax may be shown too high. Run it again in a minute.`,
                ],
              }
            : cur,
        );
    } catch (e) {
      setError(
        `Couldn't look up market prices for the tokens with no purchase we can see, so for now they count at ₹0 cost and the tax may show too high. ${e instanceof Error ? e.message : ""}`.trim(),
      );
    } finally {
      setEstimating(false);
    }
  }

  async function onSign(address: string) {
    const c = connected.find((x) => x.address === address);
    if (!c || !report || !data) return;
    setError("");
    try {
      let message = current?.message;
      if (!message) {
        const hashes = [await sha256Hex(toEfilingCsv(report, incomeHead)), await sha256Hex(toScheduleVdaCsv(report, incomeHead))];
        message = proofMessage(data.wallets, report.fy, hashes, new Date());
      }
      const sig = await signMessage(c.wallet, c.account, message);
      const signer = { address, signature: bs58.encode(sig) };
      setSigning({ report, head: incomeHead, message, signers: [...(current?.signers ?? []).filter((s) => s.address !== address), signer] });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Signing was cancelled.");
    }
  }

  // The memo is paid for by one of the report's wallets; any of them proves the same thing.
  const payer = connected.find((c) => reportWallets.includes(c.address) && canSendTransactions(c.wallet));
  const [anchoring, setAnchoring] = useState(false);
  async function onAnchor() {
    if (!payer || !report || !proof || !current) return;
    setAnchoring(true);
    setError("");
    try {
      const memo = anchorMemo(report.fy, await sha256Hex(toEfilingCsv(report, incomeHead)));
      const sig = await sendMemo(payer.wallet, payer.account, memo);
      setSigning({ ...current, anchorTx: sig });
      // List it on /stats. The server reads it back from Solana before listing it; failure here doesn't matter.
      void fetch("/api/stats/proof", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ signature: sig }) }).catch(() => {});
    } catch (e) {
      setError(e instanceof Error ? e.message : "The transaction was not sent.");
    } finally {
      setAnchoring(false);
    }
  }

  // The form shows until a report is in; then one line says what's shown, with a way back to the form.
  const showForm = formOpen || (!data && !loading);
  const shownWallets = data?.wallets ?? pending?.wallets ?? [];

  return (
    <VStack gap={8}>
      {!showForm ? (
        <Card padding={4} elevation="low" className="print:hidden">
          <h1 className="sr-only">How much tax do you owe on your Solana trades?</h1>
          <HStack gap={3} wrap="wrap" vAlign="center">
            <Text color="secondary">
              {shownWallets.length === 1 ? "Wallet" : "Wallets"} {shownWallets.map(shortAddr).join(", ")} · FY {data?.fy ?? fy}
            </Text>
            <Button variant="secondary" size="sm" label="Change wallet or year" onClick={() => setFormOpen(true)} />
          </HStack>
        </Card>
      ) : (
      /* Form-two-column: the context on one flank, the form opposite. */
      <Grid columns={{ minWidth: 380, repeat: "fit" }} gap={10} align="start" className="print:hidden">
        <VStack gap={4}>
          <Text type="supporting" color="secondary">
            For crypto users in India
          </Text>
          <Heading level={1} type="display-2" textWrap="balance">
            How much tax do you owe on your Solana trades?
          </Heading>
          <Text type="large" weight="normal" color="secondary" textWrap="pretty" className="max-sm:hidden">
            In India, every swap counts as selling a coin, even one token for another, and the profit is taxed. Paste a wallet address or connect your wallet: we price
            each swap at the moment it happened, in rupees at that day&apos;s rate, work out the tax, and fill in the crypto section of your income-tax return for you.
          </Text>
          {/* On a phone the first thing to press (a sample wallet) has to be on the first screen: a shorter lede, no badges. */}
          <Text type="large" weight="normal" color="secondary" textWrap="pretty" className="sm:hidden">
            In India every swap is a sale, even token to token, and the profit is taxed. Paste a wallet address, or try a sample below.
          </Text>
          <Text type="supporting" color="secondary" textWrap="balance" className="max-sm:hidden">
            Flat 30% tax, plus 4% cess · Oldest coins sold first · File ready for your return · Proof the wallet is yours
          </Text>
          {/* On a two-column screen the open-in-wallet QR sits under the hero, so the form card is no taller than this
              column; below lg it stays in the form card (and the QR is hidden on phones). */}
          {available.length === 0 && (
            <div className="hidden lg:block" style={{ paddingTop: 8 }}>
              <OpenInWallet path="/" />
            </div>
          )}
        </VStack>

        <Card padding={6} elevation="low">
          <VStack gap={5}>
            <VStack gap={3}>
              <Text type="label">1. Your Solana wallet</Text>
              {available.length > 0 ? (
                <VStack gap={2}>
                  <HStack gap={2} wrap="wrap">
                    {available.map((w) => (
                      <Button
                        key={w.name}
                        variant="secondary"
                        label={connected.some((c) => c.wallet.name === w.name) ? `Connect another ${w.name} account` : `Connect ${w.name}`}
                        // eslint-disable-next-line @next/next/no-img-element
                        icon={<img src={w.icon} alt="" width={16} height={16} />}
                        onClick={() => onConnect(w)}
                      />
                    ))}
                  </HStack>
                  {connected.length > 0 && (
                    <Text type="supporting" color="secondary">
                      Connected: {connected.map((c) => shortAddr(c.address)).join(", ")}. Trade from more than one wallet, or with a trading bot? Switch account in
                      your wallet and connect again: purchases in one wallet are matched to sales in another.
                    </Text>
                  )}
                </VStack>
              ) : (
                <Text type="supporting" color="secondary">
                  No wallet extension found. Paste your address instead: it works the same, and nothing is signed.
                </Text>
              )}
              {addresses.map((a, i) => (
                <TextInput
                  key={i}
                  label={i === 0 ? "Wallet address" : `Wallet address ${i + 1}`}
                  isLabelHidden={i === 0}
                  description={i === 0 ? "In Phantom or Solflare, tap your account name to copy it. It starts with letters and numbers, about 44 long." : undefined}
                  value={a}
                  onChange={(v) => {
                    setAddresses((prev) => prev.map((x, j) => (j === i ? v : x)));
                    setFieldErrors((e) => (e[i] ? { ...e, [i]: "" } : e));
                  }}
                  status={fieldErrors[i] ? { type: "error", message: fieldErrors[i] } : undefined}
                  onEnter={() => void run()}
                  placeholder="Paste a Solana wallet address"
                  hasClear
                  hasSpellCheck={false}
                  autoCapitalize="off"
                />
              ))}
              <HStack gap={2} wrap="wrap">
                {addresses.length < 3 && (
                  <Button variant="ghost" size="sm" label="+ Add another wallet you own" onClick={() => setAddresses((p) => [...p, ""])} />
                )}
                {addresses.length > 1 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    label="Remove last"
                    onClick={() => {
                      setAddresses((p) => p.slice(0, -1));
                      setFieldErrors({});
                    }}
                  />
                )}
              </HStack>
              <HStack gap={2} wrap="wrap" vAlign="center">
                <Text type="supporting" color="secondary">
                  Just looking? These are real public wallets:
                </Text>
                {SAMPLES.map((s) => (
                  <Button
                    key={s.address}
                    variant="secondary"
                    size="sm"
                    label={s.label}
                    isDisabled={loading}
                    onClick={() => {
                      setAddresses([s.address]);
                      void run([s.address]);
                    }}
                  />
                ))}
              </HStack>
            </VStack>

            <Divider />

            <VStack gap={3}>
              <Text type="label">2. Financial year</Text>
              {years.length > 0 && (
                <SegmentedControl label="Financial year" value={fy} onChange={setFy} layout="fill">
                  {/* Just "2026-27": with "FY " in front, a phone cut every label to "FY 2026-…". */}
                  {years.map((y) => (
                    <SegmentedControlItem key={y} value={y} label={y} />
                  ))}
                </SegmentedControl>
              )}
              {fy && fy === currentFy && (
                <Text type="supporting" color="secondary">
                  FY {fy} is still running: you&apos;ll see your tax so far and your next advance-tax date.
                </Text>
              )}
              <Selector
                label="Look back for purchase prices"
                description="Tokens you sell this year may have been bought earlier. Reading earlier swaps finds what you paid."
                value={history}
                onChange={(v) => v && setHistory(v)}
                options={[
                  { value: "0", label: "Only this year" },
                  { value: "1", label: "1 year before (recommended)" },
                  { value: "2", label: "2 years before" },
                  { value: "3", label: "3 years before" },
                ]}
              />
            </VStack>

            <Button variant="primary" size="lg" label={loading ? "Reading your swaps…" : "Work out my tax"} isLoading={loading} onClick={() => void run()} width="100%" />
            {error && <Banner status="error" title={error} collapsible={false} />}
            {/* Below the button, so the button and any error stay in view on a laptop screen. */}
            {available.length === 0 && (
              <div className="lg:hidden">
                <VStack gap={5}>
                  <Divider />
                  <OpenInWallet path="/" />
                </VStack>
              </div>
            )}
          </VStack>
        </Card>
      </Grid>
      )}

      {loading && pending && (
        <Card id="working" padding={6} elevation="low" className="print:hidden">
          <VStack gap={3}>
            <Heading level={2}>
              Reading every swap from {pending.wallets.length === 1 ? shortAddr(pending.wallets[0]) : `your ${pending.wallets.length} wallets`}
            </Heading>
            <Text color="secondary" textWrap="pretty">
              Coingecko lists each swap since {niceDate(pending.fromDay)} with the dollar price of both tokens at that moment, and we turn each one into rupees. The
              first look usually takes 5 to 15 seconds, a little longer for a wallet with thousands of swaps; after that it&apos;s quick.
            </Text>
            <Waiting label="Reading swaps…" since={pending.since} />
          </VStack>
        </Card>
      )}

      {data && report && (
        <VStack id="results" gap={8}>
          {frozenAt && (
            <Banner
              className="print:hidden"
              status={fileMatches === true ? "success" : fileMatches === false ? "warning" : "info"}
              title={
                fileMatches === true
                  ? "This is the ITR file your blink result names"
                  : fileMatches === false
                    ? "This ITR file isn't the one your blink result names"
                    : `The report as it stood at ${istTime(frozenAt)}`
              }
              description={
                fileMatches === true
                  ? `The report is rebuilt as it stood at ${istTime(frozenAt)}, when the blink worked it out: swaps after that are left out. The ITR file below has the same SHA-256 (${recordLink!.sha!.slice(0, 8)}…) that Record on Solana writes.`
                  : fileMatches === false
                    ? `The report is rebuilt as it stood at ${istTime(frozenAt)}, but its ITR file's SHA-256 (${fileSha!.sha.slice(0, 8)}…) isn't ${recordLink!.sha!.slice(0, 8)}…. A price you typed or Business income changes the file; so can a market price that was still moving that day.`
                    : "Swaps after that are left out, so the ITR file is the one the blink worked out."
              }
              collapsible={false}
            />
          )}
          <Results
            report={report}
            wallets={data.wallets}
            warnings={data.warnings}
            images={data.images ?? {}}
            coveredTo={data.to}
            costs={costs}
            onCost={(mint, v) => setCosts((c) => ({ ...c, [mint]: { ...c[mint], inr: v, kind: "user" } }))}
            onCostDate={(mint, day) => setCosts((c) => (c[mint] ? { ...c, [mint]: { ...c[mint], acquiredOn: day } } : c))}
            incomeHead={incomeHead}
            onIncomeHead={setIncomeHead}
            estimating={estimating}
            since={pending?.since ?? 0}
            earlier={earlier}
            onPickFy={(f) => {
              setFy(f);
              void run(data.wallets, f);
            }}
            usingEstimates={useEstimates && !!estimates}
            canUseEstimates={!!estimates}
            onToggleEstimates={() => setUseEstimates((u) => !u)}
            strictTaxInr={strictReport?.totals.totalTaxInr ?? 0}
            cardTaxInr={cardReport?.totals.totalTaxInr ?? null}
            holdings={holdings?.forReport === data.generatedAt ? holdings.data : null}
            untracedCost={untracedCost}
            usdInrNow={rateAt(data.rates, Date.now())}
            signStatus={signStatus}
            onSign={(a) => void onSign(a)}
            proof={proof}
            canAnchor={!!payer}
            anchoring={anchoring}
            onAnchor={onAnchor}
            error={error}
          />
        </VStack>
      )}
    </VStack>
  );
}
