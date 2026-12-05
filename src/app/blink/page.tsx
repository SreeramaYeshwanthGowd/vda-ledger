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
            <Text type="large" weight="normal" color="secondary">
              Share{" "}
              <Text type="large" as="span" weight="semibold">
                vda-ledger.vercel.app/tax
              </Text>{" "}
              and anyone can check their tax without leaving the post or chat. Wallets and apps that support Solana &ldquo;blinks&rdquo; (links that show buttons) draw it as
              the card below: connect, pick the year, and the card turns into your tax. Checking signs nothing and needs no SOL. Afterwards you can record the result on
              Solana, if you choose to sign with your wallet. Try it here, with your wallet, any address or a sample wallet.
            </Text>
            <Text type="supporting" color="secondary">
              For developers: this page draws the card from{" "}
              <Link href="/api/actions/tax" isExternalLink>
                the same Solana Action API
              </Link>{" "}
              that wallets read.
            </Text>
          </VStack>
          <BlinkPreview />
        </VStack>
      </LayoutContent>
    </Layout>
  );
}
