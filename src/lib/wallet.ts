"use client";

/**
 * Minimal Solana wallet support through the Wallet Standard (Phantom, Solflare,
 * Backpack and others register themselves). We only need two things:
 * the wallet's address, and a signed message proving the user owns it.
 */
import { useSyncExternalStore } from "react";
import { getWallets } from "@wallet-standard/app";
import { StandardConnect, type StandardConnectFeature } from "@wallet-standard/features";
import {
  SolanaSignAndSendTransaction,
  SolanaSignMessage,
  type SolanaSignAndSendTransactionFeature,
  type SolanaSignMessageFeature,
} from "@solana/wallet-standard-features";
import { PublicKey, Transaction, TransactionInstruction } from "@solana/web3.js";
import { Buffer } from "buffer";
import bs58 from "bs58";
import { MEMO_PROGRAM_ID } from "./anchor";

type AnyWallet = ReturnType<ReturnType<typeof getWallets>["get"]>[number];
type Account = AnyWallet["accounts"][number];

export interface SolWallet {
  name: string;
  icon: string;
  raw: AnyWallet;
}

function isSolana(w: AnyWallet): boolean {
  return StandardConnect in w.features && SolanaSignMessage in w.features && w.chains.some((c) => c.startsWith("solana:"));
}

export function listWallets(): SolWallet[] {
  if (typeof window === "undefined") return [];
  return getWallets()
    .get()
    .filter(isSolana)
    .map((w) => ({ name: w.name, icon: w.icon, raw: w }));
}

/** Calls back whenever a wallet extension registers or unregisters. Returns an unsubscribe function. */
export function onWalletsChange(cb: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const { on } = getWallets();
  const off1 = on("register", cb);
  const off2 = on("unregister", cb);
  return () => {
    off1();
    off2();
  };
}

// A stable snapshot for useSyncExternalStore: only replaced when wallets change.
let snapshot: SolWallet[] = [];
const EMPTY: SolWallet[] = [];

function subscribe(cb: () => void): () => void {
  snapshot = listWallets();
  return onWalletsChange(() => {
    snapshot = listWallets();
    cb();
  });
}

/** Installed Solana wallets, kept up to date as extensions register. */
export function useSolanaWallets(): SolWallet[] {
  return useSyncExternalStore(subscribe, () => snapshot, () => EMPTY);
}

export async function connect(w: SolWallet): Promise<{ address: string; account: Account }> {
  const feature = w.raw.features[StandardConnect] as StandardConnectFeature[typeof StandardConnect];
  const { accounts } = await feature.connect();
  const account = accounts[0];
  if (!account) throw new Error(`${w.name} did not share an account.`);
  return { address: account.address, account };
}

export function canSendTransactions(w: SolWallet): boolean {
  return SolanaSignAndSendTransaction in w.raw.features;
}

/**
 * Write a memo on Solana mainnet, signed and paid by the wallet (one signature, about
 * 0.000005 SOL). Returns the transaction signature in base58.
 */
export async function sendMemo(w: SolWallet, account: Account, memo: string): Promise<string> {
  const res = await fetch("/api/solana?op=blockhash");
  const bh = await res.json();
  if (!res.ok) throw new Error(bh.error ?? "Could not reach Solana.");
  const bytes = buildMemoTx(account.address, memo, bh.blockhash, bh.lastValidBlockHeight);
  const feature = w.raw.features[SolanaSignAndSendTransaction] as SolanaSignAndSendTransactionFeature[typeof SolanaSignAndSendTransaction];
  const [out] = await feature.signAndSendTransaction({ account, chain: "solana:mainnet", transaction: bytes });
  return bs58.encode(out.signature);
}

/** An unsigned transaction with one Memo instruction, signed and paid by `owner`. */
export function buildMemoTx(owner: string, memo: string, blockhash: string, lastValidBlockHeight: number): Uint8Array {
  const payer = new PublicKey(owner);
  const tx = new Transaction({ feePayer: payer, blockhash, lastValidBlockHeight });
  tx.add(
    new TransactionInstruction({
      programId: new PublicKey(MEMO_PROGRAM_ID),
      keys: [{ pubkey: payer, isSigner: true, isWritable: false }],
      data: Buffer.from(memo, "utf8"),
    }),
  );
  return new Uint8Array(tx.serialize({ requireAllSignatures: false, verifySignatures: false }));
}

export async function signMessage(w: SolWallet, account: Account, message: string): Promise<Uint8Array> {
  const feature = w.raw.features[SolanaSignMessage] as SolanaSignMessageFeature[typeof SolanaSignMessage];
  const [out] = await feature.signMessage({ account, message: new TextEncoder().encode(message) });
  return out.signature;
}
