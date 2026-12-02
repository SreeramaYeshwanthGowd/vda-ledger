import "server-only";

// Minimal Telegram Bot API client for the /tax bot (see src/app/api/telegram/route.ts).

const token = () => process.env.TELEGRAM_BOT_TOKEN ?? "";

/**
 * The secret Telegram sends back on every webhook call, so nobody else can post fake updates.
 * Derived from the bot token, so there's no second value to configure.
 */
export async function webhookSecret(): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`vda-ledger-telegram:${token()}`));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 48);
}

export async function tg<T = unknown>(method: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(`https://api.telegram.org/bot${token()}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  const json = (await res.json()) as { ok: boolean; result: T; description?: string };
  if (!json.ok) throw new Error(`Telegram ${method}: ${json.description ?? res.status}`);
  return json.result;
}

/** Escape text for Telegram's HTML parse mode. */
export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export interface Update {
  message?: { message_id: number; chat: { id: number; type: string }; text?: string };
}
