import { afterEach, describe, expect, it, vi } from "vitest";

// Golden fixture (F7): a call to the Telegram Bot API that hangs gives up after 10 s.

vi.mock("server-only", () => ({}));
const { tg, TG_TIMEOUT_MS } = await import("../telegram");

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("golden: Telegram API calls", () => {
  it("give up after 10 s instead of holding the reply", async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      "fetch",
      vi.fn((_u: string, init: { signal: AbortSignal }) => new Promise((_, reject) => init.signal.addEventListener("abort", () => reject(new Error("aborted"))))),
    );
    let outcome = "pending";
    const call = tg("sendMessage", { chat_id: 1, text: "hi" }).then(
      () => (outcome = "sent"),
      (e: Error) => (outcome = e.message),
    );
    await vi.advanceTimersByTimeAsync(TG_TIMEOUT_MS - 1);
    expect(outcome).toBe("pending");
    await vi.advanceTimersByTimeAsync(1);
    await call;
    expect(TG_TIMEOUT_MS).toBe(10_000);
    expect(outcome).toBe("Telegram sendMessage: no answer within 10 s");
  });
});
