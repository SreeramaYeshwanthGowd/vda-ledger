import type { NextRequest } from "next/server";
import bs58 from "bs58";
import { CoingeckoError, tokenSymbols, usdInrRates, walletTrades } from "@/lib/coingecko";
import { toSwaps } from "@/lib/normalize";
import { fyBounds, type Swap } from "@/lib/tax";

export const maxDuration = 60;

const MAX_WALLETS = 3;
const DAY_MS = 86_400_000;

// Per-IP limit so a public deployment cannot burn the API key. Per server instance only.
const hits = new Map<string, number[]>();
function limited(ip: string): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 3600_000);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > 20;
}

function validWallet(a: string): boolean {
  try {
    return bs58.decode(a).length === 32; // a Solana address is 32 bytes in base58
  } catch {
    return false;
  }
}

/**
 * GET /api/report?wallets=addr1,addr2&fy=2025-26&history=1
 * Returns every swap from `history` years before the financial year up to its end,
 * plus USD/INR rates. The tax itself is computed in the browser (src/lib/tax.ts).
 */
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const fy = p.get("fy") ?? "";
  const wallets = [...new Set((p.get("wallets") ?? "").split(",").map((w) => w.trim()).filter(Boolean))];
  const historyYears = Math.min(3, Math.max(0, Number(p.get("history") ?? "1") || 0));

  if (!/^\d{4}-\d{2}$/.test(fy)) return Response.json({ error: "Pick a financial year like 2025-26." }, { status: 400 });
  if (!wallets.length) return Response.json({ error: "Add a Solana wallet address." }, { status: 400 });
  if (wallets.length > MAX_WALLETS) return Response.json({ error: `Up to ${MAX_WALLETS} wallets at a time.` }, { status: 400 });
  const bad = wallets.find((w) => !validWallet(w));
  if (bad) return Response.json({ error: `That doesn't look like a Solana address: ${bad}` }, { status: 400 });

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (limited(ip)) return Response.json({ error: "Too many reports from this network. Try again in an hour." }, { status: 429 });

  const { start, end } = fyBounds(fy);
  const now = new Date();
  const to = end < now ? end : now;
  const from = new Date(start.getTime() - historyYears * 365 * DAY_MS);

  try {
    const raw = await Promise.all(wallets.map((w) => walletTrades(w, from, to)));
    const mints = raw.flat().flatMap((t) => [t.attributes.from_token_address, t.attributes.to_token_address]);
    const [symbols, rates] = await Promise.all([tokenSymbols(mints), usdInrRates(from, to)]);

    const swaps: Swap[] = [];
    const stats = { anomalous: 0, repriced: 0, duplicates: 0, unmatched: 0 };
    wallets.forEach((w, i) => {
      const r = toSwaps(w, raw[i], symbols);
      swaps.push(...r.swaps);
      for (const k of Object.keys(stats) as (keyof typeof stats)[]) stats[k] += r.stats[k];
    });

    const warnings: string[] = [];
    if (stats.repriced)
      warnings.push(`${stats.repriced} swap(s) had prices on the two sides that disagreed by more than 3x; we valued them by the SOL or stablecoin side. They're marked "price checked" in the table.`);
    if (stats.anomalous) warnings.push(`${stats.anomalous} swap(s) were flagged by Coingecko as having unusual prices. They're marked "unusual price" in the table.`);
    if (to < end) warnings.push(`The year isn't over yet: this covers swaps up to ${to.toISOString().slice(0, 10)}.`);

    return Response.json({
      fy,
      wallets,
      from: from.toISOString(),
      to: to.toISOString(),
      swaps,
      rates,
      warnings,
      generatedAt: now.toISOString(),
    });
  } catch (e) {
    const status = e instanceof CoingeckoError ? (e.status === 401 || e.status === 403 ? 502 : e.status) : 500;
    console.error(e);
    return Response.json({ error: e instanceof Error ? e.message : "Something went wrong." }, { status: status >= 400 ? status : 500 });
  }
}
