"use client";

import { Layout, LayoutContent } from "@astryxdesign/core/Layout";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Grid } from "@astryxdesign/core/Grid";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Link } from "@astryxdesign/core/Link";
import { Badge } from "@astryxdesign/core/Badge";
import { inr, niceDate, shortAddr } from "@/lib/format";
import type { Stats } from "@/lib/stats";

function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <Card variant="muted" padding={4}>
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

/** Wallets checked per day, as plain bars. */
function Daily({ days }: { days: Stats["daily"] }) {
  const max = Math.max(1, ...days.map((d) => d.wallets));
  return (
    <HStack gap={1} vAlign="end" style={{ height: 120 }} role="img" aria-label="Wallets checked per day, last 14 days">
      {days.map((d) => (
        <VStack key={d.day} gap={1} hAlign="center" style={{ flex: 1, height: "100%", justifyContent: "flex-end" }}>
          <Text type="supporting" color="secondary" hasTabularNumbers>
            {d.wallets || ""}
          </Text>
          <div
            title={`${niceDate(d.day)}: ${d.wallets} wallet${d.wallets === 1 ? "" : "s"}`}
            style={{ width: "100%", height: `${(d.wallets / max) * 80}%`, minHeight: 2, borderRadius: 3, background: "var(--color-accent, #f26b1d)", opacity: d.wallets ? 1 : 0.25 }}
          />
        </VStack>
      ))}
    </HStack>
  );
}

export default function StatsView({ stats: s }: { stats: Stats }) {
  return (
    <Layout height="auto" contentWidth={960}>
      <LayoutContent padding={6} role="main">
        <VStack gap={8} paddingBlock={6}>
          <VStack gap={2}>
            <Heading level={1}>Who&apos;s using VDA Ledger</Heading>
            <Text type="large" color="secondary">
              Live numbers. Reports recorded on Solana are listed with their transactions, so you can check each one yourself on Solscan. Wallet counts come from our
              server. The two sample wallets on the start page are never counted.
            </Text>
          </VStack>

          {!s.enabled && (
            <Card variant="yellow" padding={4}>
              <Text>Usage counting isn&apos;t switched on for this deployment yet.</Text>
            </Card>
          )}

          <Grid columns={{ minWidth: 190, repeat: "fit" }} gap={3}>
            <Tile label="Different wallets checked" value={String(s.wallets)} note="Across the website, the blink and Telegram" />
            <Tile label="Telegram bot users" value={String(s.telegramUsers)} note="Different chats with @vdaledger_bot" />
            <Tile label="Reports recorded on Solana" value={String(s.proofs.length)} note="Signed by the wallet's owner, listed below" />
            <Tile label="Results shared" value={String(s.shares.length)} note="Listed here by their owners" />
          </Grid>

          <Card padding={5}>
            <VStack gap={4}>
              <HStack gap={2} vAlign="center" wrap="wrap">
                <Heading level={2}>Wallets checked per day</Heading>
                <Text type="supporting" color="secondary">
                  Last 14 days, Indian time
                </Text>
              </HStack>
              <Daily days={s.daily} />
              <HStack gap={2} wrap="wrap">
                <Badge variant="neutral" label={`Website: ${s.byChannel.web} wallets, ${s.runs.web} reports`} />
                <Badge variant="neutral" label={`Telegram: ${s.byChannel.telegram} wallets, ${s.runs.telegram} reports`} />
                <Badge variant="neutral" label={`Blink: ${s.byChannel.blink} wallets, ${s.runs.blink} reports`} />
                <Badge variant="neutral" label={`Sample-wallet runs (not counted): ${s.runs.sample}`} />
              </HStack>
            </VStack>
          </Card>

          <VStack gap={3}>
            <Heading level={2}>Recorded on Solana</Heading>
            <Text color="secondary">
              Each is a transaction signed by the wallet that owns the report, carrying the SHA-256 of its Schedule VDA file in a memo. The server reads every one back
              from Solana before listing it.
            </Text>
            {s.proofs.length ? (
              <Card padding={0}>
                <VStack gap={0}>
                  {s.proofs.map((p) => (
                    <HStack key={p.signature} gap={3} vAlign="center" wrap="wrap" padding={3} className="border-b border-border last:border-b-0">
                      <Text hasTabularNumbers weight="semibold">
                        {shortAddr(p.wallet)}
                      </Text>
                      <Badge variant="neutral" label={`FY ${p.fy}`} />
                      <Text color="secondary">{p.blockTime ? niceDate(new Date(p.blockTime * 1000).toISOString()) : ""}</Text>
                      <Link href={`https://solscan.io/tx/${p.signature}`} isExternalLink>
                        {`${p.signature.slice(0, 10)}… on Solscan`}
                      </Link>
                    </HStack>
                  ))}
                </VStack>
              </Card>
            ) : (
              <Card variant="muted" padding={4}>
                <Text color="secondary">None yet.</Text>
              </Card>
            )}
          </VStack>

          <VStack gap={3}>
            <Heading level={2}>Recently shared</Heading>
            {s.shares.length ? (
              <Card padding={0}>
                <VStack gap={0}>
                  {s.shares.slice(0, 20).map((x) => (
                    <HStack key={x.url} gap={3} vAlign="center" wrap="wrap" padding={3} className="border-b border-border last:border-b-0">
                      <Link href={`https://solscan.io/account/${x.wallet}`} isExternalLink>
                        {shortAddr(x.wallet)}
                      </Link>
                      <Badge variant="neutral" label={`FY ${x.fy}`} />
                      <Text hasTabularNumbers>{x.taxInr > 0 ? inr(x.taxInr) : "No tax"}</Text>
                      <Text color="secondary">{niceDate(x.at)}</Text>
                      <Link href={x.url}>See the card</Link>
                    </HStack>
                  ))}
                </VStack>
              </Card>
            ) : (
              <Card variant="muted" padding={4}>
                <Text color="secondary">None yet.</Text>
              </Card>
            )}
          </VStack>
        </VStack>
      </LayoutContent>
    </Layout>
  );
}
