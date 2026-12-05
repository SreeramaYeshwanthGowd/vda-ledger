"use client";

import { Layout, LayoutContent } from "@astryxdesign/core/Layout";
import { VStack } from "@astryxdesign/core/VStack";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import VerifyForm from "@/components/VerifyForm";

export default function VerifyPage() {
  return (
    <Layout height="auto" contentWidth={760}>
      <LayoutContent padding={6} role="main">
      <VStack gap={6} paddingBlock={6}>
        <VStack gap={2}>
          <Heading level={1}>Verify a Schedule VDA report</Heading>
          <Text type="large" weight="normal" color="secondary">
            For chartered accountants and reviewers. Add the proof file and the CSV you were given, or the Solana transaction from &ldquo;Record on Solana&rdquo;. We
            check, in your browser, that the wallet&apos;s owner signed this exact file. Your files are not uploaded.
          </Text>
        </VStack>
        <VerifyForm />
      </VStack>
      </LayoutContent>
    </Layout>
  );
}
