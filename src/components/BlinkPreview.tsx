"use client";

import { useEffect, useState } from "react";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Button } from "@astryxdesign/core/Button";
import { TextInput } from "@astryxdesign/core/TextInput";
import { Banner } from "@astryxdesign/core/Banner";
import { Spinner } from "@astryxdesign/core/Spinner";
import { Link } from "@astryxdesign/core/Link";
import { shortAddr } from "@/lib/format";
import { checkSignable, nextFor, pressBlocked, stepFor, type BlinkAction, type LinkedAction } from "@/lib/blink-client";
import { canSendTransactions, connect, signAndSend, useSolanaWallets, type SolWallet } from "@/lib/wallet";
import Waiting from "./Waiting";

// A tiny blink client: renders our Solana Action from its API the way a wallet or X would, so it can be tried without
// a blink-aware extension. "Record on Solana" hands the unsigned memo transaction to the connected wallet, which shows
// it and lets the user decide; this page never signs or sends anything itself.

const ACTION_API = "/api/actions/tax";
const SAMPLE = "H4osqQzpS9NMywUemGAdytntePEtP1ZvSrsSoW1bVRRC";

type Connected = { wallet: SolWallet; account: Awaited<ReturnType<typeof connect>>["account"]; address: string };

export default function BlinkPreview() {
  const wallets = useSolanaWallets();
  const [action, setAction] = useState<BlinkAction | null>(null);
  const [account, setAccount] = useState("");
  const [connected, setConnected] = useState<Connected | null>(null);
  const [busy, setBusy] = useState<{ label: string; wait: string } | null>(null);
  const [error, setError] = useState("");
  const [signature, setSignature] = useState("");

  useEffect(() => {
    fetch(ACTION_API)
      .then((r) => r.json())
      .then(setAction)
      .catch(() => setError("Couldn't load the action."));
  }, []);

  async function press(link: LinkedAction) {
    const blocked = pressBlocked(link, account, connected && { address: connected.address, canSend: canSendTransactions(connected.wallet) });
    if (blocked) return setError(blocked);
    setError("");
    setBusy({
      label: link.label,
      wait:
        link.type === "transaction"
          ? "Preparing the transaction…"
          : link.href.includes("/recorded")
            ? "Asking Solana for the transaction…"
            : "Reading every swap and pricing it in rupees…",
    });
    try {
      const res = await fetch(link.href, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ account: account.trim() }) });
      const body = await res.json().catch(() => ({}));
      const step = stepFor(res.ok, res.status, body);
      if (step.kind === "error") throw new Error(step.message);
      if (step.kind === "navigate") return window.location.assign(step.path);
      if (step.kind === "show") return setAction(step.action);
      // A transaction: checked here first, then the wallet shows it and the user decides.
      const safe = checkSignable(step.transaction, connected!.address);
      if (!safe.ok) throw new Error(safe.reason);
      setBusy({ label: link.label, wait: "Waiting for your wallet: check the memo there, then approve or reject." });
      const sig = await signAndSend(connected!.wallet, connected!.account, step.transaction);
      setSignature(sig);
      if (step.callback) {
        // The action reads the transaction back from Solana before it says "Recorded" (links.next of type post).
        setBusy({ label: link.label, wait: "Sent. Waiting for Solana to confirm it…" });
        const r = await fetch(step.callback, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ account: account.trim(), signature: sig }) });
        const next = nextFor(r.ok, r.status, await r.json().catch(() => ({})));
        if (next.kind === "error") throw new Error(next.message);
        if (next.kind === "show") setAction(next.action);
      } else if (step.next) setAction(step.next);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <VStack gap={4}>
      <Card padding={5}>
        <VStack gap={3}>
          <Text type="label">Your wallet</Text>
          <HStack gap={2} wrap="wrap">
            {wallets.map((w) => (
              <Button
                key={w.name}
                variant="secondary"
                size="sm"
                label={`Connect ${w.name}`}
                onClick={() =>
                  connect(w)
                    .then((c) => {
                      setConnected({ wallet: w, account: c.account, address: c.address });
                      setAccount(c.address);
                    })
                    .catch((e) => setError(e instanceof Error ? e.message : "Could not connect."))
                }
              />
            ))}
            <Button variant="secondary" size="sm" label="Use a sample wallet" onClick={() => setAccount(SAMPLE)} />
          </HStack>
          {wallets.length === 0 && (
            <Text type="supporting" color="secondary">
              No wallet extension in this browser, so there&apos;s nothing to connect: paste an address below or use the sample wallet. In a wallet app, the blink
              connects for you.
            </Text>
          )}
          <TextInput label="Wallet address" isLabelHidden value={account} onChange={setAccount} placeholder="Or paste a Solana address" hasClear hasSpellCheck={false} />
        </VStack>
      </Card>

      {action ? (
        <Card padding={0} elevation="low" style={{ maxWidth: 440, overflow: "hidden" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={action.icon} alt="" width={440} height={440} style={{ display: "block", width: "100%", height: "auto" }} />
          <VStack gap={3} padding={5}>
            <Text type="supporting" color="secondary">
              vda-ledger.vercel.app{account ? ` · ${shortAddr(account)}` : ""}
            </Text>
            <Heading level={3}>{action.title}</Heading>
            <Text color="secondary">{action.description}</Text>
            {action.type !== "completed" && (
              <HStack gap={2} wrap="wrap">
                {(action.links?.actions ?? []).map((l) => (
                  <Button
                    key={l.href + l.label}
                    variant={l.type === "transaction" ? "secondary" : "primary"}
                    label={l.label}
                    isLoading={busy?.label === l.label}
                    isDisabled={!!busy}
                    onClick={() => void press(l)}
                  />
                ))}
              </HStack>
            )}
            {action.links?.actions.some((l) => l.type === "transaction") && action.type !== "completed" && (
              <Text type="supporting" color="secondary">
                Record on Solana is optional: your wallet signs a memo with your ITR file&apos;s fingerprint (SHA-256), for a network fee of about 0.000005 SOL.
              </Text>
            )}
            {/* After signing: on the completed card, and on "waiting to confirm" too, so the transaction can be followed. */}
            {signature && (action.type === "completed" || action.title.startsWith("Sent")) && (
              <HStack gap={4} wrap="wrap">
                <Link href={`https://solscan.io/tx/${signature}`} isExternalLink>
                  See the record on Solscan
                </Link>
                <Link href={`/verify?tx=${signature}`}>Check it on the verify page</Link>
              </HStack>
            )}
            {/* The action answers within about 15 seconds, with the result or a "still working" card. */}
            {busy && <Waiting label={busy.wait} />}
            {error && <Banner status="error" title={error} collapsible={false} />}
          </VStack>
        </Card>
      ) : (
        !error && <Spinner />
      )}
    </VStack>
  );
}
