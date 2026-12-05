import { after, type NextRequest } from "next/server";
import { cardUrl, signedQuery } from "@/lib/actions";
import { CREDIT_TEXT, CREDIT_URL } from "@/lib/credit";
import { count, inr, qty, shortAddr } from "@/lib/format";
import { overLimit } from "@/lib/ratelimit";
import { buildReport, isAddress } from "@/lib/report-data";
import { fyError, fyInText, fyOf } from "@/lib/tax";
import { sharePostText } from "@/lib/share-text";
import { BOT_USERNAME, botId, esc, tg, webhookSecret, type Message, type Update } from "@/lib/telegram";
import { readStats, recordReport } from "@/lib/stats";
import { TIMED_OUT, within } from "@/lib/blink";

export const maxDuration = 60;

const BOT_LINK = `https://t.me/${BOT_USERNAME}`;
/** The longest a person waits for the answer before being told to ask again. */
const REPLY_WITHIN_MS = 45_000;
const TAKING_LONGER =
  "This wallet has a lot of swaps, so it's taking longer than usual. Send the address again in a minute: the second look is usually much quicker. Nothing is signed and no funds move.";
// Coingecko's attribution line, linked, under every number the bot sends.
const CREDIT_HTML = `<a href="${esc(CREDIT_URL)}">${esc(CREDIT_TEXT)}</a>`;

// Buttons that let one user bring the next: forward the bot to a friend, or add it to a group.
const FRIEND_TEXT = "Every Solana swap is a taxable sale in India. This bot works out your tax from a wallet address, read-only:";
const shareWithFriend = { text: "Send to a friend who trades", url: `https://t.me/share/url?${new URLSearchParams({ url: BOT_LINK, text: FRIEND_TEXT })}` };
const addToGroup = { text: "Add me to a group", url: `${BOT_LINK}?startgroup=true` };

const HELP = [
  "<b>How much tax do you owe on your Solana trades?</b>",
  "",
  "Send me a Solana wallet address and I'll work out the tax on its swaps for this financial year: every swap priced at the moment it happened, in rupees at that day's rate, India's 30% rule, losses not set off.",
  "",
  "For another year, add it after the address, e.g. <code>&lt;address&gt; 2025-26</code> (FY25-26 and 2025-2026 work too).",
  "In a group, use <code>/tax &lt;address&gt;</code>.",
  "Read-only: nothing is signed and no funds move. Not tax advice.",
  "",
  "/stats shows how many people use VDA Ledger.",
].join("\n");

const GROUP_HELLO = [
  "<b>Hi! I work out Indian crypto tax on Solana swaps.</b>",
  "",
  "Anyone here can type <code>/tax &lt;wallet address&gt;</code> and I'll reply with the tax for this financial year: every swap priced in rupees, India's 30% rule, and a link to the file for the ITR.",
  "Read-only, nothing to sign. Not tax advice.",
].join("\n");

/**
 * Telegram webhook. Replies at once (Telegram retries slow webhooks) and does the work after the
 * response: the report takes 5–15 seconds the first time (up to ~30 for thousands of swaps), the same pipeline as the
 * website and the blink.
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
  if (!msg) return new Response("ok");
  const origin = req.nextUrl.origin;

  after(async () => {
    try {
      await handle(msg, origin);
    } catch (e) {
      console.error(e);
      await tg("sendMessage", { chat_id: msg.chat.id, text: "Something went wrong reading that wallet. Try again in a minute." }).catch(() => {});
    }
  });
  return new Response("ok");
}

async function handle(msg: Message, origin: string) {
  const chatId = msg.chat.id;
  const isPrivate = msg.chat.type === "private";
  // In a group, answer under the message that asked, so busy chats stay readable.
  const replyTo = isPrivate ? {} : { reply_parameters: { message_id: msg.message_id, allow_sending_without_reply: true } };

  // Just added to a group: say what the bot does, once.
  if (msg.new_chat_members?.some((m) => m.id === botId())) {
    await tg("sendMessage", { chat_id: chatId, text: GROUP_HELLO, parse_mode: "HTML", reply_markup: { inline_keyboard: [[shareWithFriend]] } });
    return;
  }

  const text = msg.text?.trim();
  if (!text) return;
  if (/^\/stats(@\w+)?\b/i.test(text)) return statsReply(chatId, origin, replyTo);

  const address = text.split(/\s+/).find(isAddress);
  if (!address) {
    // In private chats, explain; in groups, only when spoken to with a /command.
    if (isPrivate || text.startsWith("/"))
      await tg("sendMessage", { chat_id: chatId, text: HELP, parse_mode: "HTML", reply_markup: { inline_keyboard: [[addToGroup], [shareWithFriend]] }, ...replyTo });
    return;
  }
  // "2025-26", "2025-2026", "FY25-26", "AY 2026-27"…; none means this year. Something year-like that
  // can't be read gets a question back rather than a silent "this year".
  const said = fyInText(text);
  const fy = said && "fy" in said ? said.fy : fyOf(new Date());
  const badFy = said && "error" in said ? said.error : fyError(fy);
  if (badFy) {
    await tg("sendMessage", { chat_id: chatId, text: badFy, ...replyTo });
    return;
  }
  // Limit per person, not per chat, so one busy group doesn't lock everyone out.
  const person = String(msg.from?.id ?? chatId);
  if (overLimit(person, "telegram", 10)) {
    await tg("sendMessage", { chat_id: chatId, text: "That's a lot of checks for one hour. Try again later, or use the website.", ...replyTo });
    return;
  }

  await tg("sendMessage", {
    chat_id: chatId,
    text: `Reading every swap from ${shortAddr(address)} for FY ${fy}. That usually takes 5 to 15 seconds, up to about 30 for a wallet with thousands of swaps…`,
    ...replyTo,
  });
  await tg("sendChatAction", { chat_id: chatId, action: "upload_photo" });

  // A reply within 45 s whatever happens, inside Vercel's 60 s. A wallet that takes longer gets no figure, only a
  // note to ask again; the work carries on until the limit, so the price data is ready on this instance.
  const work = buildReport([address], fy);
  const built = await within(work, REPLY_WITHIN_MS);
  if (built === TIMED_OUT) {
    await tg("sendMessage", { chat_id: chatId, text: TAKING_LONGER, ...replyTo });
    await work.catch(() => undefined);
    return;
  }
  const { report, failedMints } = built;
  const t = report.totals;
  const result = { fy, taxInr: t.totalTaxInr, gainsInr: t.incomeInr, swaps: report.swapsInYear };
  const full = `${origin}/?${new URLSearchParams({ wallet: address, fy })}`;

  // Counted only after the answer is out, so the person never waits on it.
  const record = () => recordReport("telegram", [address], msg.from?.id ?? chatId);

  if (report.swapsInYear === 0) {
    await tg("sendMessage", {
      chat_id: chatId,
      text: `No swaps found from ${shortAddr(address)} in FY ${fy}, so nothing to report. Trade from another wallet too? Add both on the website.`,
      reply_markup: { inline_keyboard: [[{ text: "Open VDA Ledger", url: full }], [shareWithFriend]] },
      ...replyTo,
    });
    await record();
    return;
  }

  const share = `${origin}/share?${await signedQuery({ ...result, wallet: address })}`;
  const tweet = `https://x.com/intent/post?${new URLSearchParams({ text: sharePostText(fy, t.totalTaxInr, report.swapsInYear), url: share })}`;
  // Every line is built from numbers we produced, so only the <b> tags are markup.
  const lines = [
    t.totalTaxInr > 0 ? `<b>You owe about ${inr(t.totalTaxInr)}</b> for FY ${fy}` : `<b>No tax due</b> on your swaps in FY ${fy}`,
    t.totalTaxInr > 0
      ? `30% of ${inr(t.incomeInr)} in taxable gains from ${count(report.swapsInYear, "swap")}, plus a 4% cess.`
      : report.swapsInYear === 1
        ? "Your swap made no gain. It still goes in your return, with income of ₹0."
        : `None of your ${qty(report.swapsInYear)} swaps made a gain. They still go in your return, with income of ₹0.`,
    t.totalTaxInr > 0 && t.ignoredLossInr < 0
      ? t.incomeInr + t.ignoredLossInr < 0
        ? `Overall these swaps lost ${inr(-(t.incomeInr + t.ignoredLossInr))}, and the tax is still due: Indian law taxes each gain on its own.`
        : `${inr(-t.ignoredLossInr)} of losses can't lower it under Indian law.`
      : "",
    t.incomeFromEstimatedCostInr > 0 ? "Some purchase prices are market estimates; type in what you really paid on the website." : "",
    failedMints > 0 ? `Prices for ${count(failedMints, "token")} couldn't be loaded just now, so the figure may be high.` : "",
  ].filter(Boolean);

  await tg("sendPhoto", {
    chat_id: chatId,
    photo: await cardUrl(origin, result),
    caption: `${lines.join("\n")}\n\n${esc(`Wallet ${shortAddr(address)}. Not tax advice.`)}\n${CREDIT_HTML}`,
    parse_mode: "HTML",
    reply_markup: {
      inline_keyboard: [
        [{ text: "Every swap + file for your ITR", url: full }],
        [{ text: "Share on X", url: tweet }, shareWithFriend],
        ...(isPrivate ? [[addToGroup]] : []),
      ],
    },
    ...replyTo,
  });
  await record();
}

/** /stats: the same live numbers as the website's usage page. */
async function statsReply(chatId: number, origin: string, replyTo: object) {
  const s = await readStats();
  const lines = s.enabled
    ? [
        "<b>VDA Ledger usage</b>",
        `${count(s.wallets, "different wallet")} checked`,
        `· website ${qty(s.byChannel.web)}, Telegram ${qty(s.byChannel.telegram)}, blink ${qty(s.byChannel.blink)}`,
        s.telegramUsers === 1 ? "1 person has used this bot" : `${qty(s.telegramUsers)} people have used this bot`,
        `${count(s.proofs.length, "report")} recorded on Solana, each checkable on Solscan`,
        `${count(s.shares.length, "result")} shared`,
        "",
        "Sample wallets aren't counted.",
      ]
    : ["Usage counting isn't switched on yet."];
  await tg("sendMessage", {
    chat_id: chatId,
    text: lines.join("\n"),
    parse_mode: "HTML",
    reply_markup: { inline_keyboard: [[{ text: "See the usage page", url: `${origin}/stats` }]] },
    ...replyTo,
  });
}
