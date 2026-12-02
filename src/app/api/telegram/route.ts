import { after, type NextRequest } from "next/server";
import { cardUrl, signedQuery } from "@/lib/actions";
import { inr, shortAddr } from "@/lib/format";
import { overLimit } from "@/lib/ratelimit";
import { buildReport, isAddress } from "@/lib/report-data";
import { fyOf } from "@/lib/tax";
import { esc, tg, webhookSecret, type Update } from "@/lib/telegram";
import { readStats, recordReport } from "@/lib/stats";

export const maxDuration = 60;

const HELP = [
  "<b>How much tax do you owe on your Solana trades?</b>",
  "",
  "Send me a Solana wallet address and I'll work out the tax on its swaps for this financial year: every swap priced in rupees at the moment it happened, India's 30% rule, losses not set off.",
  "",
  "For another year, add it after the address, e.g. <code>&lt;address&gt; 2025-26</code>.",
  "Read-only: nothing is signed and no funds move. Not tax advice.",
  "",
  "/stats shows how many people use VDA Ledger.",
].join("\n");

/**
 * Telegram webhook. Replies at once (Telegram retries slow webhooks) and does the work after the
 * response: the report takes 5–35 seconds, the same pipeline as the website and the blink.
 */
export async function POST(req: NextRequest) {
  if (!process.env.TELEGRAM_BOT_TOKEN) return new Response("not configured", { status: 404 });
  if (req.headers.get("x-telegram-bot-api-secret-token") !== (await webhookSecret())) return new Response("forbidden", { status: 403 });

  let update: Update;
  try {
    update = await req.json();
  } catch {
    return new Response("ok");
  }
  const msg = update.message;
  const text = msg?.text?.trim();
  if (!msg || !text) return new Response("ok");
  const chatId = msg.chat.id;
  const origin = req.nextUrl.origin;

  after(async () => {
    try {
      await reply(chatId, text, origin, msg.chat.type === "private");
    } catch (e) {
      console.error(e);
      await tg("sendMessage", { chat_id: chatId, text: "Something went wrong reading that wallet. Try again in a minute." }).catch(() => {});
    }
  });
  return new Response("ok");
}

/** /stats: the same live numbers as the website's usage page. */
async function statsReply(chatId: number, origin: string) {
  const s = await readStats();
  const lines = s.enabled
    ? [
        "<b>VDA Ledger usage</b>",
        `${s.wallets} different wallets checked`,
        `· website ${s.byChannel.web}, Telegram ${s.byChannel.telegram}, blink ${s.byChannel.blink}`,
        `${s.telegramUsers} people have used this bot`,
        `${s.proofs.length} reports recorded on Solana, each checkable on Solscan`,
        `${s.shares.length} results shared`,
        "",
        "Sample wallets aren't counted.",
      ]
    : ["Usage counting isn't switched on yet."];
  await tg("sendMessage", {
    chat_id: chatId,
    text: lines.join("\n"),
    parse_mode: "HTML",
    reply_markup: { inline_keyboard: [[{ text: "See the usage page", url: `${origin}/stats` }]] },
  });
}

async function reply(chatId: number, text: string, origin: string, isPrivate: boolean) {
  if (/^\/stats(@\w+)?\b/i.test(text)) return statsReply(chatId, origin);
  const address = text.split(/\s+/).find(isAddress);
  if (!address) {
    // In private chats, explain; in groups, only when spoken to with a /command.
    if (isPrivate || text.startsWith("/")) await tg("sendMessage", { chat_id: chatId, text: HELP, parse_mode: "HTML" });
    return;
  }
  if (overLimit(String(chatId), "telegram", 10)) {
    await tg("sendMessage", { chat_id: chatId, text: "That's a lot of checks for one hour. Try again later, or use the website." });
    return;
  }
  const fy = /\b(\d{4}-\d{2})\b/.exec(text)?.[1] ?? fyOf(new Date());

  await tg("sendMessage", { chat_id: chatId, text: `Reading every swap from ${shortAddr(address)} for FY ${fy}. Busy wallets take up to a minute…` });
  await tg("sendChatAction", { chat_id: chatId, action: "upload_photo" });

  const { report, failedMints } = await buildReport([address], fy);
  await recordReport("telegram", [address], chatId);
  const t = report.totals;
  const result = { fy, taxInr: t.totalTaxInr, gainsInr: t.incomeInr, swaps: report.swapsInYear };
  const full = `${origin}/?${new URLSearchParams({ wallet: address, fy })}`;

  if (report.swapsInYear === 0) {
    await tg("sendMessage", {
      chat_id: chatId,
      text: `No swaps found from ${shortAddr(address)} in FY ${fy}, so nothing to report. Trade from another wallet too? Add both on the website.`,
      reply_markup: { inline_keyboard: [[{ text: "Open VDA Ledger", url: full }]] },
    });
    return;
  }

  const share = `${origin}/share?${await signedQuery({ ...result, wallet: address })}`;
  const tweet = `https://x.com/intent/post?${new URLSearchParams({ text: `My Solana trades for FY ${fy}: about ${inr(t.totalTaxInr)} in tax under India's 30% rule. Check yours:`, url: share })}`;
  // Every line is built from numbers we produced, so only the <b> tags are markup.
  const lines = [
    t.totalTaxInr > 0 ? `<b>You owe about ${inr(t.totalTaxInr)}</b> for FY ${fy}` : `<b>No tax due</b> on your swaps in FY ${fy}`,
    t.totalTaxInr > 0 ? `30% of ${inr(t.incomeInr)} in taxable gains from ${report.swapsInYear} swaps, plus a 4% cess.` : `None of your ${report.swapsInYear} swaps made a gain.`,
    t.ignoredLossInr < 0 ? `${inr(-t.ignoredLossInr)} of losses can't lower it under Indian law.` : "",
    t.incomeFromEstimatedCostInr > 0 ? "Some purchase prices are market estimates; type in what you really paid on the website." : "",
    failedMints > 0 ? `Prices for ${failedMints} token(s) couldn't be loaded just now, so the figure may be high.` : "",
  ].filter(Boolean);

  await tg("sendPhoto", {
    chat_id: chatId,
    photo: await cardUrl(origin, result),
    caption: `${lines.join("\n")}\n\n${esc(`Wallet ${shortAddr(address)}. Not tax advice.`)}`,
    parse_mode: "HTML",
    reply_markup: {
      inline_keyboard: [[{ text: "Every swap + file for your ITR", url: full }], [{ text: "Share on X", url: tweet }]],
    },
  });
}
