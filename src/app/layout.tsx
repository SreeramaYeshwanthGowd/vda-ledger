import type { Metadata } from "next";
import "./globals.css";
import { Providers } from "./providers";
import AppFrame from "@/components/AppFrame";

const description =
  "Connect a Solana wallet and see the crypto tax you owe in India, swap by swap, priced in rupees at the moment of each trade. Download your Schedule VDA.";

export const metadata: Metadata = {
  metadataBase: new URL("https://vda-ledger.vercel.app"),
  title: "VDA Ledger · India crypto tax for Solana wallets",
  description,
  // Shared links get the same card as the blink.
  openGraph: { title: "How much tax do you owe on your Solana trades?", description, images: [{ url: "/api/actions/tax/card", width: 640, height: 640 }] },
  twitter: { card: "summary", title: "How much tax do you owe on your Solana trades?", description, images: ["/api/actions/tax/card"] },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-IN">
      <body>
        <Providers>
          <AppFrame>{children}</AppFrame>
        </Providers>
      </body>
    </html>
  );
}
