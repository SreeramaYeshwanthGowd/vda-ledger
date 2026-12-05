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
import { checkProof, hashesInMessage, sha256Hex, yearInMessage, type Proof } from "@/lib/proof";
import { checkAnchor, type AnchorTx } from "@/lib/anchor";

type Result = { ok: boolean; lines: string[]; tx?: string; memo?: string };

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

  useEffect(() => {
    fetch(SAMPLE_PROOF, { method: "HEAD" })
      .then((r) => {
        setHasSample(r.ok);
        // /verify?sample=1, linked from a sample wallet's report: check the sample proof straight away.
        if (r.ok && new URLSearchParams(window.location.search).has("sample")) void trySample();
      })
      .catch(() => setHasSample(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
        const when = tx.blockTime ? new Date(tx.blockTime * 1000).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "unknown time";
        lines.push(check.ok ? `Recorded on Solana on ${when}.` : `On-chain record: ${check.reason}`);
        // The memo exactly as the chain has it, so anyone can compare it with the file's SHA-256 themselves.
        if (tx.memo) memo = String(tx.memo);
      }
    }
    setResult({ ok: sigOk && fileOk && anchorOk, lines, tx: p.anchorTx && anchorOk ? p.anchorTx : undefined, memo });
  }

  return (
    <Card padding={6}>
      <VStack gap={5}>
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
        {result && (
          <Banner status={result.ok ? "success" : "error"} title={result.ok ? "Verified" : "Not verified"} description={result.lines.join(" ")} collapsible={false} />
        )}
        {result?.memo && (
          <VStack gap={1}>
            <Text type="supporting" color="secondary">
              The memo as Solana has it (the long code is the file&apos;s SHA-256 fingerprint):
            </Text>
            <Text type="code" wordBreak="break-all">
              {result.memo}
            </Text>
          </VStack>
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
