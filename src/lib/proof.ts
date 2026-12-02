import bs58 from "bs58";
import nacl from "tweetnacl";

/**
 * Ownership proof: the user signs a message with their Solana wallet that names the
 * wallet, the financial year and a fingerprint (SHA-256) of the exact Schedule VDA file.
 * Anyone, e.g. a chartered accountant, can check it on the /verify page without trusting us.
 */

export interface Proof {
  message: string;
  address: string;
  /** base58 ed25519 signature */
  signature: string;
  /** optional: Solana transaction that recorded the file's SHA-256 in a memo (see anchor.ts) */
  anchorTx?: string;
}

export async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function proofMessage(address: string, fy: string, fileHash: string, at: Date): string {
  return [
    "VDA Ledger ownership proof",
    `I control the Solana wallet ${address}.`,
    `Report: Schedule VDA, financial year ${fy}.`,
    `File SHA-256: ${fileHash}`,
    `Signed: ${at.toISOString()}`,
  ].join("\n");
}

export function verifyProof(p: Proof): boolean {
  try {
    const pub = bs58.decode(p.address);
    const sig = bs58.decode(p.signature);
    if (pub.length !== 32 || sig.length !== 64) return false;
    if (!p.message.includes(p.address)) return false;
    return nacl.sign.detached.verify(new TextEncoder().encode(p.message), sig, pub);
  } catch {
    return false;
  }
}

/** Pull the file hash out of a proof message, if present. */
export function hashInMessage(message: string): string | null {
  return /File SHA-256: ([0-9a-f]{64})/.exec(message)?.[1] ?? null;
}
