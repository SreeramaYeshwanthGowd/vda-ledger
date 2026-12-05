import type { NextRequest } from "next/server";
import { ImageResponse } from "next/og";
import { count, inr, qty, shortAddr } from "@/lib/format";
import { cardIsSigned } from "@/lib/actions";
import { CREDIT_TEXT } from "@/lib/credit";

const num = (v: string | null) => (v && /^\d{1,13}$/.test(v) ? Number(v) : null);

/**
 * The result picture: the question before you connect, your tax after. Unsigned numbers get the question.
 * Square for blinks and Telegram; `?wide=1` gives the 1200x630 shape X and others use for link previews.
 */
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const wide = p.get("wide") === "1";
  const [width, height] = wide ? [1200, 630] : [640, 640];
  const fy = /^\d{4}-\d{2}$/.test(p.get("fy") ?? "") ? p.get("fy") : null;
  const tax = num(p.get("tax"));
  const gains = num(p.get("gains"));
  const swaps = num(p.get("swaps"));
  const result = fy && tax !== null && gains !== null && swaps !== null && (await cardIsSigned(p));
  const wallet = result ? p.get("w") : null;

  return new ImageResponse(
    (
      <div
        style={{ width, height, display: "flex", flexDirection: "column", justifyContent: "space-between", padding: wide ? 64 : 48, background: "#14110f", color: "#f5f1ea" }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <div style={{ width: 40, height: 40, borderRadius: 10, background: "#f26b1d", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 26, fontWeight: 700, color: "#14110f" }}>
            ₹
          </div>
          <div style={{ fontSize: 28, fontWeight: 700 }}>VDA Ledger</div>
        </div>
        {result ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ fontSize: 30, color: "#b8b0a4" }}>{tax! > 0 ? `Crypto tax for FY ${fy}` : `FY ${fy}`}</div>
            <div style={{ fontSize: tax! > 0 ? (wide ? 110 : 84) : 60, fontWeight: 700, lineHeight: 1.05 }}>{tax! > 0 ? inr(tax!) : swaps ? "No tax due" : "No swaps found"}</div>
            {swaps! > 0 && (
              <div style={{ fontSize: 28, color: "#b8b0a4" }}>
                {tax! > 0 ? `30% of ${inr(gains!)} in gains, plus 4%, from ${count(swaps!, "swap")}` : swaps === 1 ? "1 swap, not at a gain" : `${qty(swaps!)} swaps, none at a gain`}
              </div>
            )}
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div style={{ fontSize: wide ? 68 : 60, fontWeight: 700, lineHeight: 1.1 }}>How much tax do you owe on your Solana trades?</div>
            <div style={{ fontSize: 28, color: "#b8b0a4" }}>Every swap priced in rupees. India&apos;s 30% rule. Ready for your ITR.</div>
          </div>
        )}
        <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 22, color: "#8a8278" }}>
          <div style={{ display: "flex", justifyContent: "space-between" }}>
            <div>{wallet ? `Solana wallet ${shortAddr(wallet)} · vda-ledger.vercel.app` : "vda-ledger.vercel.app"}</div>
            <div>Not tax advice</div>
          </div>
          {/* The numbers come from Coingecko data, so the card credits it wherever it travels. */}
          {result && <div>{CREDIT_TEXT}</div>}
        </div>
      </div>
    ),
    { width, height, headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=86400, immutable" } },
  );
}
