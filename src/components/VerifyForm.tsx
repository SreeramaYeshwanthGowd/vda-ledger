"use client";

import { useEffect, useState } from "react";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Card } from "@astryxdesign/core/Card";
import { Button } from "@astryxdesign/core/Button";
import { Banner } from "@astryxdesign/core/Banner";
import { FileInput } from "@astryxdesign/core/FileInput";
import { TextArea } from "@astryxdesign/core/TextArea";
import { Text } from "@astryxdesign/core/Text";
import { Link } from "@astryxdesign/core/Link";
import { TextInput } from "@astryxdesign/core/TextInput";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { checkProof, hashesInMessage, sha256Hex, yearInMessage, type Proof } from "@/lib/proof";
import { checkAnchor, checkRecord, yearsInItrCsv, type AnchorTx } from "@/lib/anchor";
import { readTxConfirmed } from "@/lib/tx-wait";
import Disclosure from "./Disclosure";

// `tone`: neither verified nor failed (still confirming, or not found yet), so not shown in red.
type Result = { ok: boolean; tone?: "info" | "warning"; title?: string; lines: string[]; tx?: string; memo?: string };
type Mode = "proof" | "tx";

const when = (blockTime: number | null) =>
  blockTime ? new Date(blockTime * 1000).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "an unknown time";

const single = (f: File | File[] | null) => (Array.isArray(f) ? (f[0] ?? null) : f);

// A real proof made with the app, so anyone can see a verification without having one.
// The button only shows up once these files exist in public/sample/.
const SAMPLE_PROOF = "/sample/proof.json";
const SAMPLE_CSV = "/sample/schedule-vda-itr.csv";

export default function VerifyForm() {
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofText, setProofText] = useState("");
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [hasSample, setHasSample] = useState(false);
  const [checking, setChecking] = useState(false);
  const [mode, setMode] = useState<Mode>("proof");
  const [sig, setSig] = useState("");
  const [signer, setSigner] = useState("");

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    // /verify?tx=<signature>, linked from the blink after "Record on Solana": check that record straight away.
    const tx = q.get("tx");
    if (tx)
      queueMicrotask(() => {
        setMode("tx");
        setSig(tx);
        void checkTx(tx, "", null);
      });
    fetch(SAMPLE_PROOF, { method: "HEAD" })
      .then((r) => {
        setHasSample(r.ok);
        // /verify?sample=1, linked from a sample wallet's report: check the sample proof straight away.
        if (r.ok && !tx && q.has("sample")) void trySample();
      })
      .catch(() => setHasSample(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function switchMode(m: Mode) {
    setMode(m);
    setResult(null);
  }

  // The sample proof's record on Solana, checked by its transaction alone, with the same ITR file.
  async function trySampleTx() {
    const [proof, csv] = await Promise.all([fetch(SAMPLE_PROOF).then((r) => r.json() as Promise<Proof>), fetch(SAMPLE_CSV).then((r) => (r.ok ? r.text() : null))]);
    const file = csv === null ? null : new File([csv], "schedule-vda-itr.csv", { type: "text/csv" });
    setSig(proof.anchorTx ?? "");
    setSigner(proof.address);
    setCsvFile(file);
    await checkTx(proof.anchorTx ?? "", proof.address, file);
  }

  async function checkTx(signature = sig, wallet = signer, csv = csvFile) {
    setChecking(true);
    try {
      // A just-sent record can take a few seconds to confirm: a "not found" is read again for up to 20 s (R1-3).
      const read = await readTxConfirmed(
        async () => {
          const res = await fetch(`/api/solana?op=tx&sig=${encodeURIComponent(signature.trim())}`);
          return { status: res.status, body: await res.json().catch(() => ({})) };
        },
        {
          onPending: () =>
            setResult({ ok: false, tone: "info", title: "Sent, confirming…", lines: ["Solana doesn't have this transaction yet. Checking again for up to 20 seconds."] }),
        },
      );
      const tx = read.body as AnchorTx & { error?: string };
      if (read.status === 404)
        return setResult({
          ok: false,
          tone: "warning",
          title: "Not confirmed yet",
          lines: ["Solana still doesn't have this transaction. If it was just sent, press Check in a minute; if it never confirms, nothing was recorded."],
        });
      if (read.status !== 200) return setResult({ ok: false, title: "Not verified", lines: [String(tx.error ?? "The transaction could not be read.")] });
      const text = csv ? await csv.text() : null;
      const check = checkRecord(tx, text === null ? null : await sha256Hex(text), { wallet, fileYears: text === null ? [] : yearsInItrCsv(text) });
      const lines = [check.reason];
      if (check.fy) lines.push(`The memo names FY ${check.fy}, recorded on Solana on ${when(tx.blockTime)}.`);
      setResult({
        ok: check.ok,
        title: !check.ok ? "Not verified" : csv ? "Verified" : "Recorded on Solana",
        lines,
        tx: check.fy ? signature.trim() : undefined,
        memo: tx.memo ? String(tx.memo) : undefined,
      });
    } catch {
      setResult({ ok: false, title: "Not verified", lines: ["Couldn't reach the server just now. Try again in a minute."] });
    } finally {
      setChecking(false);
    }
  }

  async function trySample() {
    const [proof, csv] = await Promise.all([fetch(SAMPLE_PROOF).then((r) => r.text()), fetch(SAMPLE_CSV).then((r) => (r.ok ? r.text() : null))]);
    const file = csv === null ? null : new File([csv], "schedule-vda-itr.csv", { type: "text/csv" });
    setProofFile(null);
    setProofText(proof);
    setCsvFile(file);
    await check(proof, file);
  }

  async function check(text = proofText, csv = csvFile) {
    setChecking(true);
    try {
      await runCheck(text, csv);
    } finally {
      setChecking(false);
    }
  }

  async function runCheck(proofText: string, csvFile: File | null) {
    let p: Proof;
    try {
      p = JSON.parse(proofText);
    } catch {
      return setResult({ ok: false, lines: ["The proof isn't valid JSON."] });
    }
    const lines: string[] = [];
    const sig = checkProof(p);
    const sigOk = sig.ok;
    if (sigOk) lines.push(sig.signed.length === 1 ? `Signed by the owner of wallet ${sig.signed[0]}.` : `Signed by the owners of all ${sig.signed.length} wallets: ${sig.signed.join(", ")}.`);
    else if (sig.signed.length) lines.push(`Not every wallet signed. Missing or wrong signature for ${sig.unsigned.join(", ")}.`);
    else lines.push("The signature does not match the wallet and message.");
    let fileOk = true;
    const covered = hashesInMessage(p.message);
    if (csvFile) {
      fileOk = covered.includes(await sha256Hex(await csvFile.text()));
      lines.push(fileOk ? `${csvFile.name} is the exact file that was signed.` : `${csvFile.name} is not the file that was signed: it was changed, or it's a different report.`);
    } else {
      lines.push("Add the CSV to also check that it wasn't changed after signing.");
    }
    let anchorOk = true;
    let memo: string | undefined;
    if (p.anchorTx) {
      const res = await fetch(`/api/solana?op=tx&sig=${encodeURIComponent(p.anchorTx)}`);
      const tx = await res.json();
      if (!res.ok) {
        anchorOk = false;
        lines.push(`On-chain record: ${String(tx.error ?? "could not be read").replace(/\.$/, "")}.`);
      } else {
        const check = checkAnchor(tx as AnchorTx, sig.signed.length ? sig.signed : [p.address], covered, yearInMessage(p.message));
        anchorOk = check.ok;
        lines.push(check.ok ? `Recorded on Solana on ${when(tx.blockTime)}.` : `On-chain record: ${check.reason}`);
        // The memo exactly as the chain has it, so anyone can compare it with the file's SHA-256 themselves.
        if (tx.memo) memo = String(tx.memo);
      }
    }
    setResult({ ok: sigOk && fileOk && anchorOk, lines, tx: p.anchorTx && anchorOk ? p.anchorTx : undefined, memo });
  }

  return (
    <Card padding={6}>
      <VStack gap={5}>
        <SegmentedControl label="Check with" value={mode} onChange={(v) => switchMode(v as Mode)}>
          <SegmentedControlItem value="proof" label="A proof file" />
          <SegmentedControlItem value="tx" label="A Solana transaction" />
        </SegmentedControl>
        {mode === "tx" ? (
          <>
            {hasSample && (
              <HStack gap={3} vAlign="center" wrap="wrap">
                <Button variant="secondary" label="Try a sample record" onClick={() => void trySampleTx()} isDisabled={checking} />
                <Text type="supporting" color="secondary">
                  Loads a real record made with this app, and its ITR file, then checks them.
                </Text>
              </HStack>
            )}
            <TextInput
              label="Transaction signature"
              description="From “Record on Solana”: the wallet or Solscan shows it."
              value={sig}
              onChange={(v) => {
                setSig(v);
                setResult(null);
              }}
              hasSpellCheck={false}
            />
            <TextInput
              label="Wallet that should have signed"
              description="Optional: the client's wallet address."
              isOptional
              value={signer}
              onChange={(v) => {
                setSigner(v);
                setResult(null);
              }}
              hasSpellCheck={false}
            />
            <FileInput
              label="ITR file (.csv)"
              description="Optional: checks it's the file that was recorded, and that its sales are in the recorded year."
              isOptional
              accept=".csv,text/csv"
              value={csvFile}
              onChange={(f) => {
                setCsvFile(single(f));
                setResult(null);
              }}
            />
            <HStack>
              <Button variant="primary" label="Check" onClick={() => void checkTx()} isLoading={checking} isDisabled={!sig.trim()} />
            </HStack>
          </>
        ) : (
          <>
        {hasSample && (
          <HStack gap={3} vAlign="center" wrap="wrap">
            <Button variant="secondary" label="Try a sample proof" onClick={() => void trySample()} isDisabled={checking} />
            <Text type="supporting" color="secondary">
              Loads a real report and proof made with this app, then checks the signature, the file and the record on Solana.
            </Text>
          </HStack>
        )}
        <FileInput
          label="Proof file (.json)"
          accept=".json,application/json"
          value={proofFile}
          onChange={async (f) => {
            const file = single(f);
            setProofFile(file);
            setResult(null);
            if (file) setProofText(await file.text());
          }}
          mode="dropzone"
        />
        <TextArea
          label="Or paste the proof"
          value={proofText}
          onChange={(v) => {
            setProofText(v);
            setResult(null);
          }}
          rows={6}
          placeholder='{"message": "...", "address": "...", "signature": "..."}'
        />
        <FileInput
          label="Schedule VDA CSV"
          description="Optional: checks that the file wasn't changed after it was signed."
          isOptional
          accept=".csv,text/csv"
          value={csvFile}
          onChange={(f) => {
            setCsvFile(single(f));
            setResult(null);
          }}
        />
        <HStack>
          <Button variant="primary" label="Verify" onClick={() => void check()} isLoading={checking} isDisabled={!proofText.trim()} />
        </HStack>
          </>
        )}
        {result && (
          <Banner
            status={result.tone ?? (result.ok ? "success" : "error")}
            title={result.title ?? (result.ok ? "Verified" : "Not verified")}
            description={result.lines.join(" ")}
            collapsible={false}
          />
        )}
        {result?.memo && (
          // The raw memo is for whoever wants to compare it by hand; a newcomer can skip it.
          <Disclosure label="Technical details">
            <VStack gap={1}>
              <Text type="supporting" color="secondary">
                The memo as Solana has it (the long code is the file&apos;s SHA-256 fingerprint):
              </Text>
              <Text type="code" wordBreak="break-all">
                {result.memo}
              </Text>
            </VStack>
          </Disclosure>
        )}
        {result?.tx && (
          <Link href={`https://solscan.io/tx/${result.tx}`} isExternalLink>
            See the record on Solscan
          </Link>
        )}
      </VStack>
    </Card>
  );
}
