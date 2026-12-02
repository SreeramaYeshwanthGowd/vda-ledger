"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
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
import { Badge } from "@astryxdesign/core/Badge";
import { Divider } from "@astryxdesign/core/Divider";
import { computeReport, fyOf, istDate, toScheduleVdaCsv, type ManualCost, type RateSeries, type Swap, type TaxReport } from "@/lib/tax";
import { basisText, type Estimate } from "@/lib/estimate";
import { fyOptions, shortAddr } from "@/lib/format";
import { canSendTransactions, connect, sendMemo, signMessage, useSolanaWallets, type SolWallet } from "@/lib/wallet";
import { anchorMemo } from "@/lib/anchor";
import { proofMessage, sha256Hex, type Proof } from "@/lib/proof";
import Results from "./Results";

interface ApiData {
  fy: string;
  wallets: string[];
  from: string;
  to: string;
  swaps: Swap[];
  rates: RateSeries;
  warnings: string[];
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

/** Public wallets with real swap histories, so anyone (judges included) can try it without a wallet. */
const SAMPLES = [
  { label: "Try a casual trader", address: "BhBRmCozjt62kQhuKEn8cKKhdN3MrYbR6GJkXN4Seodv" },
  { label: "Try a busy memecoin trader", address: "H4osqQzpS9NMywUemGAdytntePEtP1ZvSrsSoW1bVRRC" },
];

// Today's financial year, read on the client only (the page is prerendered at build time).
const noop = () => () => {};
const useCurrentFy = () => useSyncExternalStore(noop, () => fyOf(new Date()), () => "");

export default function ReportApp() {
  const available = useSolanaWallets();
  const currentFy = useCurrentFy();
  const years = currentFy ? fyOptions(currentFy, 3) : [];
  const [connected, setConnected] = useState<Connected | null>(null);
  const [addresses, setAddresses] = useState<string[]>([""]);
  const [pickedFy, setFy] = useState("");
  const fy = pickedFy || currentFy;
  const [history, setHistory] = useState("1");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [data, setData] = useState<ApiData | null>(null);
  const [costs, setCosts] = useState<Record<string, CostEntry>>({});
  const [estimating, setEstimating] = useState(false);
  // Tokens already sent for estimating; ones with no market price stay unknown instead of being retried.
  const [tried, setTried] = useState<Set<string>>(new Set());
  const [signed, setSigned] = useState<{ report: TaxReport; proof: Proof } | null>(null);

  const manualCosts: ManualCost[] = useMemo(
    () =>
      Object.entries(costs)
        .filter(([, c]) => c.inr > 0)
        .map(([mint, c]) => ({ mint, inrPerToken: c.inr, kind: c.kind, acquiredOn: c.acquiredOn, note: c.note })),
    [costs],
  );
  const report = useMemo(() => (data ? computeReport(data.swaps, data.rates, data.fy, manualCosts) : null), [data, manualCosts]);
  // A signature covers one exact report; any change to the numbers drops it.
  const proof = signed && signed.report === report ? signed.proof : null;

  async function onConnect(w: SolWallet) {
    setError("");
    try {
      const c = await connect(w);
      setConnected({ wallet: w, ...c });
      setAddresses((prev) => (prev.includes(c.address) ? prev : [c.address, ...prev.filter(Boolean)].slice(0, 3)));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not connect the wallet.");
    }
  }

  async function run() {
    const wallets = addresses.map((a) => a.trim()).filter(Boolean);
    if (!wallets.length) return setError("Connect a wallet or paste a Solana address.");
    setLoading(true);
    setError("");
    setData(null);
    setCosts({});
    setTried(new Set());
    try {
      const q = new URLSearchParams({ wallets: wallets.join(","), fy, history });
      const res = await fetch(`/api/report?${q}`);
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`);
      setData(body);
      requestAnimationFrame(() => document.getElementById("results")?.scrollIntoView({ behavior: "smooth" }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  /** Fill missing purchase prices with the market price when each token arrived (see src/lib/estimate.ts). */
  async function onEstimate() {
    if (!data || !report) return;
    // The biggest still-unpriced tokens first; each click works through the next 25.
    const mints = report.unknownCost.filter((u) => u.source === "unknown" && !tried.has(u.mint)).map((u) => u.mint).slice(0, 25);
    if (!mints.length) return;
    setEstimating(true);
    setError("");
    try {
      const q = new URLSearchParams({ wallets: data.wallets.join(","), mints: mints.join(","), from: data.from, to: data.to });
      const res = await fetch(`/api/estimate?${q}`);
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`);
      setTried((prev) => new Set([...prev, ...mints]));
      setCosts((prev) => {
        const next = { ...prev };
        for (const e of body.estimates as Estimate[]) {
          if (e.inrPerToken === null || next[e.mint]?.kind === "user") continue;
          const day = istDate(e.at);
          next[e.mint] = { inr: e.inrPerToken, kind: "estimate", acquiredOn: day, note: basisText(e.basis, day) };
        }
        return next;
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not estimate prices.");
    } finally {
      setEstimating(false);
    }
  }

  async function onSign() {
    if (!connected || !report) return;
    setError("");
    try {
      const csv = toScheduleVdaCsv(report);
      const message = proofMessage(connected.address, report.fy, await sha256Hex(csv), new Date());
      const sig = await signMessage(connected.wallet, connected.account, message);
      setSigned({ report, proof: { message, address: connected.address, signature: bs58.encode(sig) } });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Signing was cancelled.");
    }
  }

  const [anchoring, setAnchoring] = useState(false);
  async function onAnchor() {
    if (!connected || !report || !proof) return;
    setAnchoring(true);
    setError("");
    try {
      const memo = anchorMemo(report.fy, await sha256Hex(toScheduleVdaCsv(report)));
      const sig = await sendMemo(connected.wallet, connected.account, memo);
      setSigned({ report, proof: { ...proof, anchorTx: sig } });
    } catch (e) {
      setError(e instanceof Error ? e.message : "The transaction was not sent.");
    } finally {
      setAnchoring(false);
    }
  }

  const canSign = !!connected && !!data?.wallets.includes(connected.address);
  const canAnchor = canSign && !!connected && canSendTransactions(connected.wallet);

  return (
    <VStack gap={8}>
      {/* Form-two-column: the context on one flank, the form opposite. */}
      <Grid columns={{ minWidth: 380, repeat: "fit" }} gap={10} align="start" className="print:hidden">
        <VStack gap={4}>
          <Badge variant="orange" label="For crypto users in India" />
          <Heading level={1} type="display-2" textWrap="balance">
            How much tax do you owe on your Solana trades?
          </Heading>
          <Text type="large" color="secondary" textWrap="pretty">
            Every swap on Solana is a taxable sale in India, even token to token. Connect your wallet: we price each swap in rupees at the moment it happened, apply
            the 30% rule, and give you the Schedule VDA table your ITR needs.
          </Text>
          <HStack gap={2} wrap="wrap">
            <Badge variant="neutral" label="30% + 4% cess" />
            <Badge variant="neutral" label="FIFO cost matching" />
            <Badge variant="neutral" label="Schedule VDA export" />
            <Badge variant="neutral" label="Wallet-signed proof" />
          </HStack>
        </VStack>

        <Card padding={6} elevation="low">
          <VStack gap={5}>
            <VStack gap={3}>
              <Text type="label">1. Your Solana wallet</Text>
              {available.length > 0 ? (
                <HStack gap={2} wrap="wrap">
                  {available.map((w) => (
                    <Button
                      key={w.name}
                      variant="secondary"
                      label={connected?.wallet.name === w.name ? `Connected: ${shortAddr(connected.address)}` : `Connect ${w.name}`}
                      // eslint-disable-next-line @next/next/no-img-element
                      icon={<img src={w.icon} alt="" width={16} height={16} />}
                      onClick={() => onConnect(w)}
                    />
                  ))}
                </HStack>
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
                  onChange={(v) => setAddresses((prev) => prev.map((x, j) => (j === i ? v : x)))}
                  onEnter={run}
                  placeholder="Paste a Solana address, e.g. 7xKX…gAsU"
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
                  <Button variant="ghost" size="sm" label="Remove last" onClick={() => setAddresses((p) => p.slice(0, -1))} />
                )}
                {SAMPLES.map((s) => (
                  <Button key={s.address} variant="ghost" size="sm" label={s.label} onClick={() => setAddresses([s.address])} />
                ))}
              </HStack>
            </VStack>

            <Divider />

            <VStack gap={3}>
              <Text type="label">2. Financial year</Text>
              {years.length > 0 && (
                <SegmentedControl label="Financial year" value={fy} onChange={setFy} layout="fill">
                  {years.map((y) => (
                    <SegmentedControlItem key={y} value={y} label={`FY ${y}`} />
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

            <Button variant="primary" size="lg" label={loading ? "Reading your swaps…" : "Work out my tax"} isLoading={loading} onClick={run} width="100%" />
            {error && <Banner status="error" title={error} collapsible={false} />}
          </VStack>
        </Card>
      </Grid>

      {data && report && (
        <VStack id="results" gap={8}>
          <Results
            report={report}
            wallets={data.wallets}
            warnings={data.warnings}
            coveredTo={data.to}
            costs={costs}
            onCost={(mint, v) => setCosts((c) => ({ ...c, [mint]: { inr: v, kind: "user" } }))}
            onEstimate={onEstimate}
            estimating={estimating}
            canEstimate={report.unknownCost.some((u) => u.source === "unknown" && !tried.has(u.mint))}
            canSign={canSign}
            signerName={connected?.wallet.name}
            onSign={onSign}
            proof={proof}
            canAnchor={canAnchor}
            anchoring={anchoring}
            onAnchor={onAnchor}
            error={error}
          />
        </VStack>
      )}
    </VStack>
  );
}
