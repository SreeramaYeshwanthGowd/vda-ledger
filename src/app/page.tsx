"use client";

import { Layout, LayoutContent } from "@astryxdesign/core/Layout";
import { VStack } from "@astryxdesign/core/VStack";
import { Grid } from "@astryxdesign/core/Grid";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Badge } from "@astryxdesign/core/Badge";
import { HStack } from "@astryxdesign/core/HStack";
import ReportApp from "@/components/ReportApp";

const STEPS = [
  {
    n: "1",
    title: "Read every swap",
    body: "Coingecko records every trade your wallet made in Solana apps like Jupiter, Raydium or Pump, with the dollar price of both tokens at that second. We read the year you pick and, to find what you paid, the year before it (up to three years back if you ask).",
  },
  {
    n: "2",
    title: "Price it in rupees",
    body: "Each swap is converted to rupees at that day's dollar rate. What you received sets the sale value, and becomes the cost of what you now hold.",
  },
  {
    n: "3",
    title: "Apply India's rules",
    body: "When you sell, the coins you bought first count as sold first, at what you paid for them. Profit is taxed at 30%, plus a 4% cess on that tax. Losses are shown but never subtracted, because the law doesn't allow it.",
  },
];

const RULES = [
  "The law calls crypto, stablecoins and most tokens Virtual Digital Assets (VDAs). Selling or swapping one counts as a sale, and the profit is taxed at a flat 30%, plus a 4% cess (an extra tax on the tax).",
  "Only what you paid for the token counts as a cost. Fees, including the 1–3% that trading bots and apps add, don't.",
  "A loss can't reduce any other income or gain, and can't be carried forward. A loss-making sale is still listed, with income of ₹0.",
  "Spending USDC counts too: if the rupee falls while you hold it, spending it creates a taxable gain in rupees.",
];

export default function Home() {
  return (
    <Layout height="auto" contentWidth={1120}>
      <LayoutContent padding={6} role="main">
      <VStack gap={10} paddingBlock={6}>
        <ReportApp />

        <VStack gap={4} id="how" className="print:hidden">
          <Heading level={2}>How it works</Heading>
          <Grid columns={{ minWidth: 260, repeat: "fit" }} gap={4}>
            {STEPS.map((s) => (
              <Card key={s.n} padding={5}>
                <VStack gap={2}>
                  <HStack gap={2} vAlign="center">
                    <Badge variant="neutral" label={s.n} />
                    <Heading level={3} weight="semibold">{s.title}</Heading>
                  </HStack>
                  <Text color="secondary">{s.body}</Text>
                </VStack>
              </Card>
            ))}
          </Grid>
        </VStack>

        <Card variant="muted" padding={6} className="print:hidden">
          <VStack gap={3}>
            <Heading level={2}>The rules, in plain words</Heading>
            <VStack gap={2}>
              {RULES.map((r) => (
                <HStack key={r} gap={2}>
                  <Text color="secondary">•</Text>
                  <Text color="secondary">{r}</Text>
                </HStack>
              ))}
            </VStack>
            <Text type="supporting" color="secondary">
              Section 115BBH of the Income-tax Act 1961, carried into the Income-tax Act 2025 from 1 April 2026. Indian exchanges hold back 1% of each sale as tax (TDS);
              swaps in a Solana app don&apos;t, so there is no TDS to claim back here. Check your return with a chartered accountant.
            </Text>
          </VStack>
        </Card>
      </VStack>
      </LayoutContent>
    </Layout>
  );
}
