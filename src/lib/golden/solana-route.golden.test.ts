import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import bs58 from "bs58";

// Golden fixture (F13): /api/solana?op=tx reads a record's transaction for /verify "Check by transaction". The RPC
// answer below is written by hand in the shape of Solana's getTransaction with encoding "jsonParsed": accountKeys carry
// a signer flag, and the Memo program's instruction is parsed to the memo text itself.

vi.mock("server-only", () => ({}));
const route = await import("@/app/api/solana/route");

const W = "H4osqQzpS9NMywUemGAdytntePEtP1ZvSrsSoW1bVRRC";
const SIG = bs58.encode(new Uint8Array(64).fill(7));
const MEMO = `vda-ledger:v1:fy=2026-27:sha256=${"ab".repeat(32)}`;
let ip = 0;
const get = (q: string) => route.GET(new NextRequest(`http://localhost/api/solana?${q}`, { headers: { "x-forwarded-for": `198.51.100.${++ip}` } }));

function rpcAnswers(result: unknown) {
  const fetch = vi.fn(async () => new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result })));
  vi.stubGlobal("fetch", fetch);
  return fetch;
}
afterEach(() => vi.unstubAllGlobals());

describe("golden: /api/solana?op=tx", () => {
  it("answers with the memo, the signers, the time and success", async () => {
    const fetch = rpcAnswers({
      slot: 380000000,
      blockTime: 1796299995,
      meta: { err: null },
      transaction: {
        message: {
          accountKeys: [
            { pubkey: W, signer: true, writable: true, source: "transaction" },
            { pubkey: "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr", signer: false, writable: false, source: "transaction" },
          ],
          instructions: [{ programId: "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr", program: "spl-memo", parsed: MEMO, stackHeight: null }],
        },
      },
    });
    const res = await get(`op=tx&sig=${SIG}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ signature: SIG, memo: MEMO, signers: [W], blockTime: 1796299995, slot: 380000000, ok: true });
    const body = JSON.parse(String((fetch.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    expect(body).toMatchObject({ method: "getTransaction", params: [SIG, { encoding: "jsonParsed", maxSupportedTransactionVersion: 1, commitment: "confirmed" }] });
  });

  it("a failed transaction says so; one with no memo has memo null", async () => {
    rpcAnswers({ slot: 1, blockTime: null, meta: { err: { InstructionError: [0, "Custom"] } }, transaction: { message: { accountKeys: [{ pubkey: W, signer: true }], instructions: [] } } });
    expect(await (await get(`op=tx&sig=${SIG}`)).json()).toEqual({ signature: SIG, memo: null, signers: [W], blockTime: null, slot: 1, ok: false });
  });

  it("refuses what isn't a signature, and says when the transaction isn't there yet", async () => {
    const bad = await get("op=tx&sig=hello");
    expect(bad.status).toBe(400);
    expect(await bad.json()).toEqual({ error: "That isn't a Solana transaction signature." });
    rpcAnswers(null);
    const missing = await get(`op=tx&sig=${SIG}`);
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ error: "Transaction not found yet. Try again in a minute." });
  });
});
