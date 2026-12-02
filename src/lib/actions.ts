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

/** The card image for a result. Only numbers go in the URL, so the image can't be made to say anything else. */
export function cardUrl(origin: string, r?: { fy: string; taxInr: number; gainsInr: number; swaps: number }): string {
  if (!r) return `${origin}/api/actions/tax/card`;
  const q = new URLSearchParams({ fy: r.fy, tax: String(Math.round(r.taxInr)), gains: String(Math.round(r.gainsInr)), swaps: String(r.swaps) });
  return `${origin}/api/actions/tax/card?${q}`;
}
