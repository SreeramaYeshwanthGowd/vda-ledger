import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "./route";

// No network: the RPC calls are stubbed. ratelimit.ts is the real one.
vi.mock("server-only", () => ({}));
vi.mock("@/lib/solana-rpc", () => ({
  rpc: vi.fn(async () => ({ value: { blockhash: "11111111111111111111111111111111", lastValidBlockHeight: 1 } })),
  anchorTx: vi.fn(async () => null),
  isSignature: (s: string) => s.length >= 80,
}));

const get = (query: string, ip: string) => GET(new NextRequest(`http://localhost/api/solana?${query}`, { headers: { "x-forwarded-for": ip } }));

describe("/api/solana", () => {
  it("is rate-limited per network like the other routes (30 an hour by default)", async () => {
    const ip = "203.0.113.10";
    for (let i = 0; i < 30; i++) expect((await get("op=blockhash", ip)).status).toBe(200);
    const res = await get("op=blockhash", ip);
    expect(res.status).toBe(429);
    expect((await res.json()).error).toMatch(/Too many requests/);
    // Someone else is unaffected.
    expect((await get("op=blockhash", "203.0.113.11")).status).toBe(200);
  });

  it("turns away bad input before it counts against anyone", async () => {
    const ip = "203.0.113.12";
    for (let i = 0; i < 40; i++) expect((await get("op=tx&sig=abc", ip)).status).toBe(400);
    expect((await get("op=nope", ip)).status).toBe(400);
    expect((await get("op=blockhash", ip)).status).toBe(200);
  });
});
