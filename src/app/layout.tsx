import type { Metadata } from "next";
import "./globals.css";
import { Providers } from "./providers";
import AppFrame from "@/components/AppFrame";

export const metadata: Metadata = {
  title: "VDA Ledger · India crypto tax for Solana wallets",
  description:
    "Connect a Solana wallet and see the crypto tax you owe in India, swap by swap, priced in rupees at the moment of each trade. Download your Schedule VDA.",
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
