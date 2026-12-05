import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { TaxReport } from "../tax";

// Golden fixtures for what the Telegram bot says: the answer's caption, line by line, the "Share on X" text, the help,
// group manners, a bad year, the per-person limit and /stats. Totals are stated directly (30% + 4% cess = 31.2% of the
// taxable gains), so these pin the wording, not the tax engine (tax.golden.json does that).
// Law behind the no-gain line: Schedule VDA lists every transfer, a loss with income nil, so a year with swaps and no
// gain still goes in the return (the blink says so too, blink.golden.test.ts).

vi.mock("server-only", () => ({}));
const tg = vi.fn(async (method: string, body: Record<string, unknown>) => ({ method, body }));
vi.mock("@/lib/telegram", async () => ({
  BOT_USERNAME: "vdaledger_bot",
  botId: () => 1,
  esc: (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"),
  tg: (m: string, b: Record<string, unknown>) => tg(m, b),
  webhookSecret: async () => "secret",
}));
const buildReport = vi.fn();
vi.mock("@/lib/report-data", async () => ({ isAddress: (await import("@/lib/address")).isAddress, buildReport: (...a: unknown[]) => buildReport(...a) }));
const readStats = vi.fn();
vi.mock("@/lib/stats", () => ({ recordReport: vi.fn(async () => {}), readStats: () => readStats() }));
const afterTasks: (() => Promise<unknown>)[] = [];
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => Promise<unknown>) => afterTasks.push(fn) }));

const { POST } = await import("@/app/api/telegram/route");

const W = "H4osqQzpS9NMywUemGAdytntePEtP1ZvSrsSoW1bVRRC";
const CREDIT = '<a href="https://www.coingecko.com/en/api?utm_source=vda-ledger&amp;utm_medium=referral">Data provided by Coingecko</a>';
const FOOT = `\n\nWallet H4os…VRRC. Not tax advice.\n${CREDIT}`;
let person = 5000;

function report(swaps: number, income: number, loss = 0, estimatedIncome = 0) {
  const totals = { considerationInr: 0, costInr: 0, incomeInr: income, incomeFromUnknownCostInr: 0, incomeFromEstimatedCostInr: estimatedIncome, ignoredLossInr: loss, taxInr: income * 0.3, cessInr: income * 0.012, totalTaxInr: income * 0.312 };
  return { totals, swapsInYear: swaps } as unknown as TaxReport;
}

async function send(text: string, opts: { type?: string; from?: number; built?: { report: TaxReport; failedMints?: number } } = {}) {
  tg.mockClear();
  afterTasks.length = 0;
  if (opts.built) buildReport.mockResolvedValue({ estimated: false, failedMints: 0, ...opts.built });
  const from = opts.from ?? ++person;
  const req = new NextRequest("http://localhost/api/telegram", {
    method: "POST",
    headers: { "x-telegram-bot-api-secret-token": "secret", "content-type": "application/json" },
    body: JSON.stringify({ message: { message_id: 7, chat: { id: from, type: opts.type ?? "private" }, from: { id: from }, text } }),
  });
  expect((await POST(req)).status).toBe(200);
  for (const t of afterTasks) await t();
  return tg.mock.calls.map(([method, body]) => ({ method, ...body }) as Call);
}
type Call = { method: string; text?: string; caption?: string; parse_mode?: string; reply_markup?: unknown; [k: string]: unknown };
const photo = (calls: Awaited<ReturnType<typeof send>>) => calls.find((c) => c.method === "sendPhoto")!;
const tweetText = (calls: Awaited<ReturnType<typeof send>>) => {
  const rows = photo(calls).reply_markup as { inline_keyboard: { text: string; url: string }[][] };
  return new URL(rows.inline_keyboard.flat().find((b) => b.text === "Share on X")!.url).searchParams.get("text");
};

beforeEach(() => {
  vi.stubEnv("TELEGRAM_BOT_TOKEN", "1:test");
  buildReport.mockReset();
});

describe("golden: the bot's answer", () => {
  it("tax due, and the swaps lost money overall", async () => {
    const calls = await send(`${W} 2026-27`, { built: { report: report(3, 20_000, -50_000) } });
    expect(calls[0]).toMatchObject({ method: "sendMessage", text: "Reading every swap from H4os…VRRC for FY 2026-27. That usually takes 5 to 15 seconds, up to about 30 for a wallet with thousands of swaps…" });
    expect(photo(calls).caption).toBe(
      "<b>You owe about ₹6,240</b> for FY 2026-27\n30% of ₹20,000 in taxable gains from 3 swaps, plus a 4% cess.\nOverall these swaps lost ₹30,000, and the tax is still due: Indian law taxes each gain on its own." + FOOT,
    );
    expect(photo(calls).parse_mode).toBe("HTML");
    expect(tweetText(calls)).toBe("My Solana trades for FY 2026-27: about ₹6,240 in tax under India's 30% rule, from 3 swaps. Check yours:");
  });

  it("tax due, some losses, estimated prices, a token without prices", async () => {
    const calls = await send(`${W} 2026-27`, { built: { report: report(2, 20_000, -5_000, 4_000), failedMints: 1 } });
    expect(photo(calls).caption).toBe(
      [
        "<b>You owe about ₹6,240</b> for FY 2026-27",
        "30% of ₹20,000 in taxable gains from 2 swaps, plus a 4% cess.",
        "₹5,000 of losses can't lower it under Indian law.",
        "Some purchase prices are market estimates; type in what you really paid on the website.",
        "Prices for 1 token couldn't be loaded just now, so the figure may be high.",
      ].join("\n") + FOOT,
    );
  });

  it("no gain: no tax, and the swaps still go in the return", async () => {
    const two = await send(`${W} 2026-27`, { built: { report: report(1_341, 0, -1_000) } });
    expect(photo(two).caption).toBe("<b>No tax due</b> on your swaps in FY 2026-27\nNone of your 1,341 swaps made a gain. They still go in your return, with income of ₹0." + FOOT);
    expect(tweetText(two)).toBe("My Solana trades for FY 2026-27: no tax due on 1,341 swaps. Check yours:");
    const one = await send(`${W} 2026-27`, { built: { report: report(1, 0, -10) } });
    expect(photo(one).caption).toBe("<b>No tax due</b> on your swaps in FY 2026-27\nYour swap made no gain. It still goes in your return, with income of ₹0." + FOOT);
    expect(tweetText(one)).toBe("My Solana trades for FY 2026-27: no tax due on 1 swap. Check yours:");
  });

  it("no swaps at all", async () => {
    const calls = await send(`${W} 2026-27`, { built: { report: report(0, 0) } });
    expect(calls.at(-1)).toMatchObject({
      method: "sendMessage",
      text: "No swaps found from H4os…VRRC in FY 2026-27, so nothing to report. Trade from another wallet too? Add both on the website.",
    });
  });
});

describe("golden: the bot's manners", () => {
  it("explains itself in a private chat; in a group only when spoken to with a command, and under that message", async () => {
    const help = await send("hello");
    expect(help).toHaveLength(1);
    expect(String(help[0].text)).toMatch(/^<b>How much tax do you owe on your Solana trades\?<\/b>\n\nSend me a Solana wallet address/);
    expect(await send("hello all", { type: "group" })).toEqual([]);
    const cmd = await send("/tax", { type: "group" });
    expect(cmd[0]).toMatchObject({ method: "sendMessage", reply_parameters: { message_id: 7, allow_sending_without_reply: true } });
  });

  it("a year that hasn't started is answered, not guessed", async () => {
    const calls = await send(`${W} 2030-31`);
    expect(calls).toEqual([{ method: "sendMessage", chat_id: person, text: "Financial year 2030-31 hasn't started yet." }]);
    expect(buildReport).not.toHaveBeenCalled();
  });

  it("ten checks an hour per person; the eleventh is told to wait", async () => {
    const me = ++person;
    for (let i = 0; i < 10; i++) expect(photo(await send(`${W} 2026-27`, { from: me, built: { report: report(2, 1000) } }))).toBeTruthy();
    expect(await send(`${W} 2026-27`, { from: me })).toEqual([
      { method: "sendMessage", chat_id: me, text: "That's a lot of checks for one hour. Try again later, or use the website." },
    ]);
  });

  it("/stats: the usage page's numbers, or says counting is off", async () => {
    readStats.mockResolvedValue({ enabled: false });
    expect((await send("/stats"))[0].text).toBe("Usage counting isn't switched on yet.");
    readStats.mockResolvedValue({ enabled: true, wallets: 12, byChannel: { web: 9, blink: 2, telegram: 3 }, telegramUsers: 4, proofs: [{}, {}], shares: [{}] });
    expect((await send("/stats@vdaledger_bot"))[0].text).toBe(
      [
        "<b>VDA Ledger usage</b>",
        "12 different wallets checked",
        "· website 9, Telegram 3, blink 2",
        "4 people have used this bot",
        "2 reports recorded on Solana, each checkable on Solscan",
        "1 result shared",
        "",
        "Sample wallets aren't counted.",
      ].join("\n"),
    );
  });
});
