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
import { shortAddr } from "@/lib/format";
import { connect, useSolanaWallets } from "@/lib/wallet";
import Waiting from "./Waiting";

// A tiny blink client: renders our Solana Action from its API the way a wallet or X would,
// so it can be tried without a blink-aware extension.

interface LinkedAction {
  type: "transaction" | "message" | "post" | "external-link";
  href: string;
  label: string;
}
interface Action {
  type?: "action" | "completed";
  icon: string;
  title: string;
  description: string;
  label: string;
  links?: { actions: LinkedAction[] };
}

const ACTION_API = "/api/actions/tax";
const SAMPLE = "H4osqQzpS9NMywUemGAdytntePEtP1ZvSrsSoW1bVRRC";

export default function BlinkPreview() {
  const wallets = useSolanaWallets();
  const [action, setAction] = useState<Action | null>(null);
  const [account, setAccount] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch(ACTION_API)
      .then((r) => r.json())
      .then(setAction)
      .catch(() => setError("Couldn't load the action."));
  }, []);

  async function press(link: LinkedAction) {
    if (!account.trim()) return setError("Connect a wallet or use the sample wallet first.");
    setError("");
    setBusy(link.label);
    try {
      const res = await fetch(link.href, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ account: account.trim() }) });
      const body = await res.json();
      if (!res.ok) throw new Error(body.message ?? `Request failed (${res.status})`);
      if (body.type === "external-link") window.location.assign(new URL(body.externalLink, window.location.origin).pathname + new URL(body.externalLink).search);
      else if (body.links?.next?.type === "inline") setAction(body.links.next.action);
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
                    .then((c) => setAccount(c.address))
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
                  <Button key={l.href + l.label} variant="primary" label={l.label} isLoading={busy === l.label} isDisabled={!!busy} onClick={() => void press(l)} />
                ))}
              </HStack>
            )}
            {/* The action answers within about 15 seconds, with the result or a "still working" card. */}
            {busy && <Waiting label="Reading every swap and pricing it in rupees…" />}
            {error && <Banner status="error" title={error} collapsible={false} />}
          </VStack>
        </Card>
      ) : (
        !error && <Spinner />
      )}
    </VStack>
  );
}
