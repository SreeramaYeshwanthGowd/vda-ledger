import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

// Golden fixtures for the Telegram bot's deadlines (F7): a reply within 45 s even for a slow wallet, the
// answer sent before usage is recorded, and a Telegram call that can't hang.

vi.mock("server-only", () => ({}));
const log: string[] = [];
const tg = vi.fn(async (method: string, body: Record<string, unknown>) => {
  log.push(`${method}${body.text ? `: ${String(body.text).slice(0, 40)}` : ""}`);
  return {};
});
vi.mock("@/lib/telegram", async () => ({
  BOT_USERNAME: "vdaledger_bot",
  botId: () => 1,
  esc: (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"),
  tg: (m: string, b: Record<string, unknown>) => tg(m, b),
  webhookSecret: async () => "secret",
}));
const buildReport = vi.fn();
vi.mock("@/lib/report-data", async () => ({ isAddress: (await import("@/lib/address")).isAddress, buildReport: (...a: unknown[]) => buildReport(...a) }));
vi.mock("@/lib/stats", () => ({
  recordReport: vi.fn(async () => void log.push("recordReport")),
  readStats: vi.fn(),
}));
const afterTasks: (() => Promise<unknown>)[] = [];
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => Promise<unknown>) => afterTasks.push(fn) }));

const { POST } = await import("@/app/api/telegram/route");
const { computeReport } = await import("@/lib/tax");

const W = "H4osqQzpS9NMywUemGAdytntePEtP1ZvSrsSoW1bVRRC";
let chat = 1000;
const update = () =>
  new NextRequest("http://localhost/api/telegram", {
    method: "POST",
    headers: { "x-telegram-bot-api-secret-token": "secret", "content-type": "application/json" },
    body: JSON.stringify({ message: { message_id: 1, chat: { id: ++chat, type: "private" }, from: { id: chat }, text: `${W} 2026-27` } }),
  });

beforeEach(() => {
  vi.stubEnv("TELEGRAM_BOT_TOKEN", "1:test");
  log.length = 0;
  afterTasks.length = 0;
  tg.mockClear();
  buildReport.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("golden: Telegram deadlines (F7)", () => {
  it("a wallet that takes longer than 45 s gets a 'send it again' reply at 45 s, with no figure", async () => {
    vi.useFakeTimers();
    buildReport.mockReturnValue(new Promise(() => {}));
    expect((await POST(update())).status).toBe(200);
    const work = afterTasks[0]();
    await vi.advanceTimersByTimeAsync(44_999);
    expect(log.some((l) => l.includes("taking longer"))).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(log).toEqual(["sendMessage: Reading every swap from H4os…VRRC for FY", "sendChatAction", "sendMessage: This wallet has a lot of swaps, so it's "]);
    const reply = tg.mock.calls[2][1].text as string;
    expect(reply).toBe(
      "This wallet has a lot of swaps, so it's taking longer than usual. Send the address again in a minute: the second look is usually much quicker. Nothing is signed and no funds move.",
    );
    expect(reply).not.toMatch(/₹/);
    void work;
  });

  it("the answer goes out before usage is recorded", async () => {
    const leg = (mint: string, amount: number, usdPrice: number) => ({ mint, symbol: mint, amount, usdPrice });
    const report = computeReport(
      [
        { id: "a", txHash: "a", time: "2026-05-01T10:00:00Z", wallet: W, sold: leg("USDC", 100, 1), bought: leg("BONK", 1000, 0.1) },
        { id: "b", txHash: "b", time: "2026-06-01T10:00:00Z", wallet: W, sold: leg("BONK", 1000, 0.25), bought: leg("USDC", 250, 1) },
      ],
      [[0, 80]],
      "2026-27",
    );
    buildReport.mockResolvedValue({ report, estimated: false, failedMints: 0 });
    await POST(update());
    await afterTasks[0]();
    expect(log.indexOf("sendPhoto")).toBeGreaterThan(-1);
    expect(log.indexOf("recordReport")).toBeGreaterThan(log.indexOf("sendPhoto"));
    expect(tg.mock.calls.find(([m]) => m === "sendPhoto")![1].caption).toMatch(/^<b>You owe about ₹6,240<\/b> for FY 2026-27\n30% of ₹20,000 in taxable gains from 2 swaps, plus a 4% cess\./);
  });
});
