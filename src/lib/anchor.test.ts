import { describe, expect, it } from "vitest";
import { anchorMemo, checkAnchor, parseAnchorMemo, type AnchorTx } from "./anchor";

const hash = "a".repeat(64);

describe("anchor memo", () => {
  it("round-trips and stays short", () => {
    const memo = anchorMemo("2026-27", hash);
    expect(memo.length).toBeLessThan(100);
    expect(parseAnchorMemo(memo)).toEqual({ fy: "2026-27", sha256: hash });
    expect(parseAnchorMemo("[12] " + memo)).toEqual({ fy: "2026-27", sha256: hash }); // RPCs may prefix the memo length
  });

  it("checks signer, file and success", () => {
    const tx: AnchorTx = { signature: "s", memo: anchorMemo("2026-27", hash), signers: ["W"], blockTime: 1, slot: 1, ok: true };
    expect(checkAnchor(tx, "W", [hash]).ok).toBe(true);
    expect(checkAnchor(tx, "W", ["b".repeat(64), hash]).ok).toBe(true);
    expect(checkAnchor(tx, "W", []).ok).toBe(true);
    expect(checkAnchor(tx, "X", [hash]).ok).toBe(false);
    expect(checkAnchor(tx, "W", ["b".repeat(64)]).ok).toBe(false);
    expect(checkAnchor({ ...tx, ok: false }, "W", [hash]).ok).toBe(false);
    expect(checkAnchor({ ...tx, memo: "hello" }, "W", [hash]).ok).toBe(false);
  });
});
