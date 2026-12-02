"use client";

import { Layout, LayoutContent } from "@astryxdesign/core/Layout";
import { VStack } from "@astryxdesign/core/VStack";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Link } from "@astryxdesign/core/Link";
import BlinkPreview from "@/components/BlinkPreview";

export default function BlinkPage() {
  return (
    <Layout height="auto" contentWidth={760}>
      <LayoutContent padding={6} role="main">
        <VStack gap={6} paddingBlock={6}>
          <VStack gap={2}>
            <Heading level={1}>Your tax, from a link</Heading>
            <Text type="large" color="secondary">
              VDA Ledger is also a Solana Action, or blink: share{" "}
              <Text type="large" as="span" weight="semibold">
                vda-ledger.vercel.app/tax
              </Text>{" "}
              and blink-aware wallets and apps show it as the card below. Connect, pick the year, and the card turns into your tax. Nothing is signed and no SOL is
              needed. This page draws the card the same way they do, from{" "}
              <Link href="/api/actions/tax" isExternalLink>
                the action&apos;s API
              </Link>
              .
            </Text>
          </VStack>
          <BlinkPreview />
        </VStack>
      </LayoutContent>
    </Layout>
  );
}
