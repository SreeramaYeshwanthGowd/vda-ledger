// Solana Actions (blinks): a link that wallets and X render as a card with buttons.
// Spec: https://github.com/solana-developers/solana-actions/tree/main/packages/actions-spec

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
 * Signs a result card's numbers, so nobody can hand-edit the URL into "VDA Ledger says I owe ₹0".
 * The key is derived from a server secret that already exists, so there's nothing extra to configure.
 */
async function cardSig(query: string): Promise<string> {
  const secret = process.env.CARD_SECRET ?? process.env.COINGECKO_API_KEY ?? "dev";
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(`vda-ledger-card:${secret}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(query)));
  return [...mac.slice(0, 12)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const cardQuery = (r: { fy: string; taxInr: number; gainsInr: number; swaps: number }) =>
  new URLSearchParams({ fy: r.fy, tax: String(Math.round(r.taxInr)), gains: String(Math.round(r.gainsInr)), swaps: String(r.swaps) }).toString();

/** The card image: the question with no result, or a signed result. */
export async function cardUrl(origin: string, r?: { fy: string; taxInr: number; gainsInr: number; swaps: number }): Promise<string> {
  if (!r) return `${origin}/api/actions/tax/card`;
  const q = cardQuery(r);
  return `${origin}/api/actions/tax/card?${q}&sig=${await cardSig(q)}`;
}

/** True if the card's numbers were produced by this server. */
export async function cardIsSigned(params: URLSearchParams): Promise<boolean> {
  const [fy, tax, gains, swaps, sig] = ["fy", "tax", "gains", "swaps", "sig"].map((k) => params.get(k) ?? "");
  if (!sig) return false;
  const q = new URLSearchParams({ fy, tax, gains, swaps }).toString();
  return sig === (await cardSig(q));
}
