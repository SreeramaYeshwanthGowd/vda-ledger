"use client";

import { Layout, LayoutContent } from "@astryxdesign/core/Layout";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import OpenInWallet from "./OpenInWallet";

export default function SharedResult({ cardSrc, wallet, fy }: { cardSrc: string; wallet: string; fy: string }) {
  const full = wallet ? `/?${new URLSearchParams({ wallet, fy })}` : "/";
  return (
    <Layout height="auto" contentWidth={760}>
      <LayoutContent padding={6} role="main">
        <VStack gap={6} paddingBlock={6}>
          <VStack gap={2}>
            <Heading level={1}>Someone shared their crypto tax</Heading>
            <Text type="large" weight="normal" color="secondary">
              In India every swap is a taxable sale, even one token for another, and profit is taxed at 30%. VDA Ledger prices each Solana swap at the moment it
              happened, in rupees at that day&apos;s rate, and fills in the crypto section of your tax return.
            </Text>
          </VStack>
          <Card padding={0} elevation="low" style={{ overflow: "hidden" }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={cardSrc} alt="Their crypto tax for the year" width={1200} height={630} style={{ display: "block", width: "100%", height: "auto" }} />
          </Card>
          <HStack gap={2} wrap="wrap">
            <Button variant="primary" size="lg" label="Check my own wallet" href="/" />
            {wallet && <Button variant="secondary" size="lg" label="See how this was worked out" href={full} />}
          </HStack>
          <OpenInWallet path="/" />
        </VStack>
      </LayoutContent>
    </Layout>
  );
}
