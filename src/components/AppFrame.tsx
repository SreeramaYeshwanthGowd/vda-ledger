"use client";

import { AppShell } from "@astryxdesign/core/AppShell";
import { TopNav } from "@astryxdesign/core/TopNav";
import { HStack } from "@astryxdesign/core/HStack";
import { VStack } from "@astryxdesign/core/VStack";
import { Button } from "@astryxdesign/core/Button";
import { Text } from "@astryxdesign/core/Text";
import { Link } from "@astryxdesign/core/Link";
import { Badge } from "@astryxdesign/core/Badge";
import { CREDIT_URL } from "@/lib/credit";

export default function AppFrame({ children }: { children: React.ReactNode }) {
  return (
    <AppShell
      height="auto"
      variant="surface"
      topNav={
        <TopNav
          className="print:hidden"
          heading={
            <Link href="/" color="primary" weight="semibold">
              <HStack gap={2} vAlign="center">
                <Badge variant="orange" label="₹" />
                <Text weight="semibold">VDA Ledger</Text>
              </HStack>
            </Link>
          }
          endContent={
            // On a phone the four links pushed into the logo; the two kept are the ones a visitor needs.
            <HStack gap={1}>
              <span className="hidden sm:contents">
                <Button variant="ghost" size="sm" label="How it works" href="/#how" />
              </span>
              <Button variant="ghost" size="sm" label="Blink" href="/blink" />
              <span className="hidden sm:contents">
                <Button variant="ghost" size="sm" label="Usage" href="/stats" />
              </span>
              <Button variant="ghost" size="sm" label="Verify a report" href="/verify" />
            </HStack>
          }
        />
      }
    >
      <VStack gap={0} minHeight="100dvh">
        {children}
        <VStack as="footer" padding={6} gap={1} hAlign="center" className="border-t border-border print:hidden">
          <Text type="supporting" color="secondary" justify="center">
            Data provided by{" "}
            <Link href={CREDIT_URL} isExternalLink>
              Coingecko
            </Link>
            . Not tax advice: check your return with a chartered accountant.
          </Text>
          <Text type="supporting" color="secondary">Built for the Long Tail hackathon on Solana.</Text>
        </VStack>
      </VStack>
    </AppShell>
  );
}
