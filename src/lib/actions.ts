// Solana Actions (blinks): a link that wallets and X render as a card with buttons.
// Spec: https://github.com/solana-developers/solana-actions/tree/main/packages/actions-spec

import { env } from "./env";

export const MAINNET = "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp";

/** CORS and version headers every Actions response needs. Only used on the Actions routes. */
export const ACTION_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,PUT,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Accept-Action-Version, X-Accept-Blockchain-Ids",
  "Access-Control-Expose-Headers": "X-Action-Version, X-Blockchain-Ids",
  "X-Action-Version": "2.4",
  "X-Blockchain-Ids": MAINNET,
};

export const actionJson = (body: unknown, status = 200) => Response.json(body, { status, headers: ACTION_HEADERS });
export const actionError = (message: string, status = 400) => actionJson({ message }, status);
export const preflight = () => new Response(null, { headers: ACTION_HEADERS });

export interface LinkedAction {
  type: "transaction" | "message" | "post" | "external-link";
  href: string;
  label: string;
}

export interface Action {
  type: "action" | "completed";
  icon: string;
  title: string;
  description: string;
  label: string;
  disabled?: boolean;
  links?: { actions: LinkedAction[] };
}

/**
 * Signs a result's numbers, so nobody can hand-edit a card or share URL into "VDA Ledger says I owe ₹0".
 * The key is derived from a server secret that already exists, so there's nothing extra to configure.
 */
async function sign(query: string): Promise<string> {
  const secret = env("CARD_SECRET") ?? env("COINGECKO_API_KEY") ?? "dev";
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(`vda-ledger-card:${secret}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(query)));
  return [...mac.slice(0, 12)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** One wallet's result for a year, as shown on cards. `wallet` is set when the owner chose to share it. */
export interface CardResult {
  fy: string;
  taxInr: number;
  gainsInr: number;
  swaps: number;
  wallet?: string;
}

const SIGNED_KEYS = ["fy", "tax", "gains", "swaps", "w"] as const;

function resultQuery(r: CardResult): string {
  const q = new URLSearchParams({ fy: r.fy, tax: String(Math.round(r.taxInr)), gains: String(Math.round(r.gainsInr)), swaps: String(r.swaps) });
  if (r.wallet) q.set("w", r.wallet);
  return q.toString();
}

/** `fy=…&tax=…&gains=…&swaps=…[&w=…]&sig=…` for a result. */
export async function signedQuery(r: CardResult): Promise<string> {
  const q = resultQuery(r);
  return `${q}&sig=${await sign(q)}`;
}

/** The card image: the question with no result, or a signed result. */
export async function cardUrl(origin: string, r?: CardResult): Promise<string> {
  if (!r) return `${origin}/api/actions/tax/card`;
  return `${origin}/api/actions/tax/card?${await signedQuery(r)}`;
}

/** True if these numbers (and wallet, if any) were produced by this server. */
export async function cardIsSigned(params: URLSearchParams): Promise<boolean> {
  const sig = params.get("sig");
  if (!sig) return false;
  const q = new URLSearchParams();
  for (const k of SIGNED_KEYS) {
    const v = params.get(k);
    if (v !== null) q.set(k, v);
  }
  return sig === (await sign(q.toString()));
}
