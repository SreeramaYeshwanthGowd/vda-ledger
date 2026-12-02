import { describe, expect, it } from "vitest";
import bs58 from "bs58";
import nacl from "tweetnacl";
import { checkProof, hashesInMessage, proofMessage, sha256Hex, verifyProof, walletsInMessage } from "./proof";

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

  it("needs a signature from every wallet the report names", async () => {
    const kps = [nacl.sign.keyPair(), nacl.sign.keyPair(), nacl.sign.keyPair()];
    const addrs = kps.map((k) => bs58.encode(k.publicKey));
    const message = proofMessage(addrs, "2026-27", [await sha256Hex("itr")], new Date("2026-12-02T00:00:00Z"));
    expect(walletsInMessage(message)).toEqual(addrs);
    const sign = (i: number) => ({ address: addrs[i], signature: bs58.encode(nacl.sign.detached(new TextEncoder().encode(message), kps[i].secretKey)) });

    const all = { message, ...sign(0), signers: [sign(0), sign(1), sign(2)] };
    expect(checkProof(all)).toEqual({ ok: true, signed: addrs, unsigned: [] });

    const partial = { message, ...sign(0), signers: [sign(0), sign(2)] };
    expect(checkProof(partial)).toEqual({ ok: false, signed: [addrs[0], addrs[2]], unsigned: [addrs[1]] });

    // A signature from a wallet the message doesn't name counts for nothing.
    const stranger = nacl.sign.keyPair();
    const extra = { address: bs58.encode(stranger.publicKey), signature: bs58.encode(nacl.sign.detached(new TextEncoder().encode(message), stranger.secretKey)) };
    expect(checkProof({ ...partial, signers: [...partial.signers, extra] }).ok).toBe(false);
  });
});
