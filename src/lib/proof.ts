import bs58 from "bs58";
import nacl from "tweetnacl";

/**
 * Ownership proof: the user signs a message with their Solana wallet that names the
 * wallet, the financial year and a fingerprint (SHA-256) of the exact Schedule VDA file.
 * A report over several wallets names all of them, and each wallet signs the same message.
 * Anyone, e.g. a chartered accountant, can check it on the /verify page without trusting us.
 */

export interface Signer {
  address: string;
  /** base58 ed25519 signature of the message */
  signature: string;
}

export interface Proof {
  message: string;
  /** the first signer, kept at the top level so single-wallet proofs stay as they were */
  address: string;
  signature: string;
  /** every wallet's signature, when the report covers more than one */
  signers?: Signer[];
  /** optional: Solana transaction that recorded the file's SHA-256 in a memo (see anchor.ts) */
  anchorTx?: string;
}

export async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const joinList = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** `fileHashes`: SHA-256 of each file the proof covers (the ITR CSV first, then the detailed CSV). */
export function proofMessage(addresses: string | string[], fy: string, fileHashes: string[], at: Date): string {
  const list = typeof addresses === "string" ? [addresses] : addresses;
  return [
    "VDA Ledger ownership proof",
    list.length === 1 ? `I control the Solana wallet ${list[0]}.` : `I control the Solana wallets ${joinList(list)}.`,
    `Report: Schedule VDA, financial year ${fy}.`,
    ...fileHashes.map((h) => `File SHA-256: ${h}`),
    `Signed: ${at.toISOString()}`,
  ].join("\n");
}

/** The wallets a proof message claims. */
export function walletsInMessage(message: string): string[] {
  const m = /I control the Solana wallets? (.+)\.$/m.exec(message);
  return m ? m[1].split(/, | and /).map((s) => s.trim()) : [];
}

export function signersOf(p: Proof): Signer[] {
  return p.signers?.length ? p.signers : [{ address: p.address, signature: p.signature }];
}

export function verifySignature(message: string, s: Signer): boolean {
  try {
    const pub = bs58.decode(s.address);
    const sig = bs58.decode(s.signature);
    if (pub.length !== 32 || sig.length !== 64) return false;
    return nacl.sign.detached.verify(new TextEncoder().encode(message), sig, pub);
  } catch {
    return false;
  }
}

export interface ProofCheck {
  ok: boolean;
  /** wallets named in the message with a valid signature */
  signed: string[];
  /** wallets named in the message with no valid signature */
  unsigned: string[];
}

/** Valid only when every wallet the message names has signed it. */
export function checkProof(p: Proof): ProofCheck {
  const claimed = walletsInMessage(p.message);
  const valid = new Set(signersOf(p).filter((s) => claimed.includes(s.address) && verifySignature(p.message, s)).map((s) => s.address));
  const signed = claimed.filter((a) => valid.has(a));
  const unsigned = claimed.filter((a) => !valid.has(a));
  return { ok: claimed.length > 0 && unsigned.length === 0, signed, unsigned };
}

export function verifyProof(p: Proof): boolean {
  return checkProof(p).ok;
}

/** The financial year a proof message names, e.g. "2026-27"; null if none. */
export function yearInMessage(message: string): string | null {
  return /financial year (\d{4}-\d{2})\./.exec(message)?.[1] ?? null;
}

/** Every file hash a proof message covers. */
export function hashesInMessage(message: string): string[] {
  return [...message.matchAll(/File SHA-256: ([0-9a-f]{64})/g)].map((m) => m[1]);
}
