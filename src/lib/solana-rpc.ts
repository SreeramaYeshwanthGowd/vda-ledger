import "server-only";
import bs58 from "bs58";
import { MEMO_PROGRAM_ID, type AnchorTx } from "./anchor";
import { env } from "./env";
import { fixtureBalances, fixturesOn } from "./fixtures";

// Solana RPC calls made from the server, so a private RPC URL (SOLANA_RPC_URL) stays private.

/** SOLANA_RPC_URL if set, else Helius when there's a key, else the public mainnet RPC. */
export function rpcUrl(): string {
  const helius = env("HELIUS_API_KEY");
  return env("SOLANA_RPC_URL") ?? (helius ? `https://mainnet.helius-rpc.com/?api-key=${helius}` : "https://api.mainnet-beta.solana.com");
}

const RPC = rpcUrl();

const TOKEN_PROGRAMS = ["TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"];
const WSOL = "So11111111111111111111111111111111111111112";

interface TokenAccounts {
  value: { account: { data: { parsed: { info: { mint: string; tokenAmount: { uiAmount: number | null } } } } } }[];
}

/** Everything a wallet holds right now, by mint, in whole tokens. Native SOL is reported as wrapped SOL, as swaps use it. */
export async function walletBalances(wallet: string): Promise<Map<string, number>> {
  if (fixturesOn()) return fixtureBalances(wallet); // VDA_FIXTURES=1: no network (see fixtures.ts)
  const [lamports, ...accounts] = await Promise.all([
    rpc<{ value: number }>("getBalance", [wallet, { commitment: "confirmed" }]),
    ...TOKEN_PROGRAMS.map((programId) => rpc<TokenAccounts>("getTokenAccountsByOwner", [wallet, { programId }, { encoding: "jsonParsed", commitment: "confirmed" }])),
  ]);
  const out = new Map<string, number>();
  const add = (mint: string, n: number) => n > 0 && out.set(mint, (out.get(mint) ?? 0) + n);
  add(WSOL, lamports.value / 1e9);
  for (const a of accounts) for (const v of a.value) add(v.account.data.parsed.info.mint, v.account.data.parsed.info.tokenAmount.uiAmount ?? 0);
  return out;
}

export async function rpc<T>(method: string, params: unknown[]): Promise<T> {
  const res = await fetch(RPC, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    cache: "no-store",
    signal: AbortSignal.timeout(15_000), // a hung RPC fails the request (callers answer "try again") instead of holding it
  });
  const body = await res.json();
  if (body.error) throw new Error(body.error.message ?? "Solana RPC error");
  return body.result as T;
}

interface ParsedTx {
  slot: number;
  blockTime: number | null;
  meta: { err: unknown } | null;
  transaction: {
    message: {
      accountKeys: { pubkey: string; signer: boolean }[];
      instructions: { programId: string; parsed?: unknown }[];
    };
  };
}

export function isSignature(sig: string): boolean {
  try {
    return bs58.decode(sig).length === 64;
  } catch {
    return false;
  }
}

/** A transaction as the /verify page and /stats need it: memo, signers, time. Null if not found yet. */
export async function anchorTx(sig: string): Promise<AnchorTx | null> {
  const tx = await rpc<ParsedTx | null>("getTransaction", [sig, { encoding: "jsonParsed", maxSupportedTransactionVersion: 1, commitment: "confirmed" }]);
  if (!tx) return null;
  const memoIx = tx.transaction.message.instructions.find((i) => i.programId === MEMO_PROGRAM_ID);
  return {
    signature: sig,
    memo: typeof memoIx?.parsed === "string" ? memoIx.parsed : null,
    signers: tx.transaction.message.accountKeys.filter((k) => k.signer).map((k) => k.pubkey),
    blockTime: tx.blockTime,
    slot: tx.slot,
    ok: tx.meta?.err == null,
  };
}
