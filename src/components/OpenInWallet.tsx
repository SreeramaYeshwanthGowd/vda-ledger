"use client";

import { useMemo, useSyncExternalStore } from "react";
import qrcode from "qrcode-generator";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Button } from "@astryxdesign/core/Button";
import { Text } from "@astryxdesign/core/Text";

// Phone browsers and in-app browsers (X, Telegram) have no wallet extension. These links open
// the page inside the Phantom or Solflare app instead, where the wallet is already there.
const phantomLink = (url: string) => `https://phantom.app/ul/browse/${encodeURIComponent(url)}?ref=${encodeURIComponent(new URL(url).origin)}`;
const solflareLink = (url: string) => `https://solflare.com/ul/v1/browse/${encodeURIComponent(url)}?ref=${encodeURIComponent(new URL(url).origin)}`;

const noop = () => () => {};
const useHref = () => useSyncExternalStore(noop, () => window.location.href, () => "");

/** A QR code drawn as SVG modules, so it follows the page's colours. */
function Qr({ text, size = 96 }: { text: string; size?: number }) {
  const cells = useMemo(() => {
    const q = qrcode(0, "M");
    q.addData(text);
    q.make();
    const n = q.getModuleCount();
    const dark: string[] = [];
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) dark.push(`M${c} ${r}h1v1h-1z`);
    return { n, d: dark.join("") };
  }, [text]);
  return (
    <svg width={size} height={size} viewBox={`-2 -2 ${cells.n + 4} ${cells.n + 4}`} role="img" aria-label="QR code to open this page in Phantom" style={{ background: "#fff", borderRadius: 8 }}>
      <path d={cells.d} fill="#14110f" />
    </svg>
  );
}

/** "Open in Phantom / Solflare" links, plus a QR code to scan from a computer. */
export default function OpenInWallet({ path }: { path?: string }) {
  const href = useHref();
  if (!href) return null;
  const url = path ? new URL(path, href).toString() : href;
  return (
    <HStack gap={4} vAlign="center" wrap="wrap">
      <div className="hidden md:block">
        <Qr text={phantomLink(url)} />
      </div>
      <VStack gap={2}>
        <Text type="supporting" color="secondary">
          On your phone? Open this page inside your wallet app, where your wallet is already connected. On a computer, scan the code with your phone&apos;s camera.
        </Text>
        <HStack gap={2} wrap="wrap">
          <Button variant="secondary" size="sm" label="Open in Phantom" href={phantomLink(url)} />
          <Button variant="ghost" size="sm" label="Open in Solflare" href={solflareLink(url)} />
        </HStack>
      </VStack>
    </HStack>
  );
}
