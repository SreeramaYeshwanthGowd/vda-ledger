import { Buffer } from "buffer";
import { Transaction } from "@solana/web3.js";
import { MEMO_PROGRAM_ID } from "./anchor";

// The rules of the /blink page's small blink client, apart from the component so they can be tested: what a press
// needs, what to do with the action's answer (Solana Actions spec), and what transaction may go to the wallet.

export interface LinkedAction {
  type: "transaction" | "message" | "post" | "external-link";
  href: string;
  label: string;
}

export interface BlinkAction {
  type?: "action" | "completed";
  icon: string;
  title: string;
  description: string;
  label: string;
  links?: { actions: LinkedAction[] };
}

/** Why this press can't go ahead, or null. `connected`: the wallet connected on this page, if any. */
export function pressBlocked(link: LinkedAction, account: string, connected: { address: string; canSend: boolean } | null): string | null {
  const address = account.trim();
  if (!address) return "Connect a wallet or use the sample wallet first.";
  if (link.type !== "transaction") return null;
  if (!connected || connected.address !== address) return "Record on Solana needs your own wallet to sign: connect it above. A sample or pasted address can't sign.";
  if (!connected.canSend) return "This wallet can't sign transactions on this page. Open the blink in your wallet app instead.";
  return null;
}

export type Step =
  | { kind: "navigate"; path: string }
  // `next`: a card to show once sent (links.next inline); `callback`: where to POST { account, signature } once sent
  // (links.next post), whose answer is the next card.
  | { kind: "sign"; transaction: Uint8Array; message: string | null; next: BlinkAction | null; callback?: string }
  | { kind: "show"; action: BlinkAction }
  | { kind: "error"; message: string };

interface Answer {
  type?: string;
  message?: string;
  externalLink?: string;
  transaction?: string;
  title?: string;
  links?: { next?: { type?: string; action?: BlinkAction; href?: string } };
}

const CANT_SHOW = "The action sent an answer this page can't show.";

/** What to do with the action's answer to a press. */
export function stepFor(ok: boolean, status: number, json: unknown): Step {
  const body = (json ?? {}) as Answer;
  if (!ok) return { kind: "error", message: body.message ?? `Request failed (${status})` };
  const inline = body.links?.next?.type === "inline" && body.links.next.action ? body.links.next.action : null;
  const callback = body.links?.next?.type === "post" && body.links.next.href ? body.links.next.href : null;
  if (body.type === "external-link" && body.externalLink) {
    const url = new URL(body.externalLink);
    return { kind: "navigate", path: url.pathname + url.search };
  }
  if (body.type === "transaction") {
    if (!body.transaction) return { kind: "error", message: "The action didn't send a transaction to sign." };
    return {
      kind: "sign",
      transaction: new Uint8Array(Buffer.from(body.transaction, "base64")),
      message: body.message ?? null,
      next: inline,
      ...(callback ? { callback } : {}),
    };
  }
  if (inline) return { kind: "show", action: inline };
  return { kind: "error", message: CANT_SHOW };
}

/** What to do with a links.next callback's answer: per the spec, the next card itself (an action or completed). */
export function nextFor(ok: boolean, status: number, json: unknown): Step {
  const body = (json ?? {}) as Answer & BlinkAction;
  if (!ok) return { kind: "error", message: body.message ?? `Request failed (${status})` };
  if ((body.type === "action" || body.type === "completed") && body.title) return { kind: "show", action: body };
  return { kind: "error", message: CANT_SHOW };
}

const RECORD_MEMO = /^vda-ledger:v1:fy=\d{4}-\d{2}:sha256=[0-9a-f]{64}$/;

/**
 * Checked before the wallet sees it: exactly one Memo instruction, a VDA Ledger record, paid by the connected wallet.
 * Anything else (a transfer, another payer) is refused here, whatever the server sent.
 */
export function checkSignable(bytes: Uint8Array, account: string): { ok: true; memo: string } | { ok: false; reason: string } {
  let tx: Transaction;
  try {
    tx = Transaction.from(bytes);
  } catch {
    return { ok: false, reason: "This page can only pass on a plain memo transaction, so it wasn't sent to your wallet." };
  }
  if (tx.feePayer?.toBase58() !== account) return { ok: false, reason: "This transaction would be paid by a different wallet, so it wasn't sent to your wallet." };
  if (tx.instructions.length !== 1 || tx.instructions[0].programId.toBase58() !== MEMO_PROGRAM_ID)
    return { ok: false, reason: "This transaction does more than write a memo, so it wasn't sent to your wallet." };
  const memo = Buffer.from(tx.instructions[0].data).toString("utf8");
  if (!RECORD_MEMO.test(memo)) return { ok: false, reason: "The memo isn't a VDA Ledger record, so it wasn't sent to your wallet." };
  return { ok: true, memo };
}
