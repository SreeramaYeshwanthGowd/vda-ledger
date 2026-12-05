import type { NextRequest } from "next/server";
import { actionError, actionJson, preflight } from "@/lib/actions";
import { isAddress } from "@/lib/report-data";
import { asOfError } from "@/lib/tax";

/**
 * POST { account }: hands the blink client a link to the full report for that wallet. With `asof` and `sha` (from a
 * finished result card), the website rebuilds the report as of that time and checks its ITR file against that SHA-256.
 */
export async function POST(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const fy = p.get("fy") ?? "";
  let account = "";
  try {
    account = String((await req.json()).account ?? "");
  } catch {}
  if (!isAddress(account) || !/^\d{4}-\d{2}$/.test(fy)) return actionError("Connect a Solana wallet first.");
  const q = new URLSearchParams({ wallet: account, fy });
  const asOf = p.get("asof");
  const sha = p.get("sha");
  if (asOf && sha && /^[0-9a-f]{64}$/.test(sha) && !asOfError(asOf, fy)) {
    q.set("asof", asOf);
    q.set("sha", sha);
  }
  return actionJson({ type: "external-link", externalLink: `${req.nextUrl.origin}/?${q}` });
}

export const OPTIONS = preflight;
