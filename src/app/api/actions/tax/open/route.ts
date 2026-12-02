import type { NextRequest } from "next/server";
import { actionError, actionJson, preflight } from "@/lib/actions";
import { isAddress } from "@/lib/report-data";

/** POST { account }: hands the blink client a link to the full report for that wallet. */
export async function POST(req: NextRequest) {
  const fy = req.nextUrl.searchParams.get("fy") ?? "";
  let account = "";
  try {
    account = String((await req.json()).account ?? "");
  } catch {}
  if (!isAddress(account) || !/^\d{4}-\d{2}$/.test(fy)) return actionError("Connect a Solana wallet first.");
  const q = new URLSearchParams({ wallet: account, fy });
  return actionJson({ type: "external-link", externalLink: `${req.nextUrl.origin}/?${q}` });
}

export const OPTIONS = preflight;
