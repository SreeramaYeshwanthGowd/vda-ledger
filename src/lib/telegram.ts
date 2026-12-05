import "server-only";
import { env } from "./env";

// Minimal Telegram Bot API client for the /tax bot (see src/app/api/telegram/route.ts).

const token = () => env("TELEGRAM_BOT_TOKEN") ?? "";

/**
 * The secret Telegram sends back on every webhook call, so nobody else can post fake updates.
 * Derived from the bot token, so there's no second value to configure.
 */
export async function webhookSecret(): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`vda-ledger-telegram:${token()}`));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 48);
}

/** A Bot API call that hasn't answered by then is given up, so it can't hold the reply past Vercel's limit. */
export const TG_TIMEOUT_MS = 10_000;

export async function tg<T = unknown>(method: string, body: Record<string, unknown>): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TG_TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(`https://api.telegram.org/bot${token()}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: ctrl.signal,
    });
  } catch (e) {
    if (ctrl.signal.aborted) throw new Error(`Telegram ${method}: no answer within ${TG_TIMEOUT_MS / 1000} s`);
    throw e;
  } finally {
    clearTimeout(timer);
  }
  const json = (await res.json()) as { ok: boolean; result: T; description?: string };
  if (!json.ok) throw new Error(`Telegram ${method}: ${json.description ?? res.status}`);
  return json.result;
}

/** Escape text for Telegram's HTML parse mode. */
export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export const BOT_USERNAME = env("TELEGRAM_BOT_USERNAME") ?? "vdaledger_bot";

/** The bot's own user id: the part of the token before the colon. */
export const botId = () => Number(token().split(":")[0]) || 0;

export interface Message {
  message_id: number;
  chat: { id: number; type: string };
  /** who sent it; in a group, a different person from the chat */
  from?: { id: number };
  text?: string;
  /** set when people (or this bot) are added to a group */
  new_chat_members?: { id: number }[];
}

export interface Update {
  message?: Message;
}
