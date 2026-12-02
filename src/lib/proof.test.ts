import { describe, expect, it } from "vitest";
import bs58 from "bs58";
import nacl from "tweetnacl";
import { hashesInMessage, proofMessage, sha256Hex, verifyProof } from "./proof";

describe("ownership proof", () => {
  it("verifies a real ed25519 signature and rejects tampering", async () => {
    const kp = nacl.sign.keyPair();
    const address = bs58.encode(kp.publicKey);
    const hash = await sha256Hex("Sl No,Date\n1,2025-08-01");
    const hash2 = await sha256Hex("detailed");
    const message = proofMessage(address, "2025-26", [hash, hash2], new Date("2026-12-02T00:00:00Z"));
    const signature = bs58.encode(nacl.sign.detached(new TextEncoder().encode(message), kp.secretKey));

    expect(verifyProof({ message, address, signature })).toBe(true);
    expect(hashesInMessage(message)).toEqual([hash, hash2]);
    expect(verifyProof({ message: message.replace("2025-26", "2024-25"), address, signature })).toBe(false);
    const other = bs58.encode(nacl.sign.keyPair().publicKey);
    expect(verifyProof({ message, address: other, signature })).toBe(false);
  });
});
