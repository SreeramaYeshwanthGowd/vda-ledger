import { describe, expect, it } from "vitest";
import { walletDeltas, type HeliusTx } from "./onchain";
import { WSOL } from "./normalize";

const W = "H4osqQzpS9NMywUemGAdytntePEtP1ZvSrsSoW1bVRRC";
const ZINU = "HuDwEgZINU";

// Shape and numbers from the real transaction 3hh1… as Helius returns it.
const tx = (over: Partial<HeliusTx> = {}): HeliusTx => ({
  signature: "3hh1",
  fee: 5_017_701,
  feePayer: W,
  transactionError: null,
  accountData: [
    { account: W, nativeBalanceChange: 3_923_321_886, tokenBalanceChanges: [] },
    {
      account: "tokenAccount",
      nativeBalanceChange: 0,
      tokenBalanceChanges: [{ userAccount: W, mint: ZINU, rawTokenAmount: { tokenAmount: "-31784156486537", decimals: 6 } }],
    },
    { account: "pool", nativeBalanceChange: -3_928_000_000, tokenBalanceChanges: [{ userAccount: "pool", mint: ZINU, rawTokenAmount: { tokenAmount: "31784156486537", decimals: 6 } }] },
  ],
  ...over,
});

describe("walletDeltas", () => {
  it("reads only the wallet's own changes and adds the fee back to SOL", () => {
    const d = walletDeltas(tx(), W)!;
    expect(d.get(ZINU)).toBeCloseTo(-31_784_156.486537, 6);
    expect(d.get(WSOL)).toBeCloseTo(3.923321886 + 0.005017701, 9);
    expect(d.size).toBe(2);
  });

  it("drops SOL dust (rent, tips) next to a token swap", () => {
    const d = walletDeltas(tx({ accountData: [{ ...tx().accountData[0], nativeBalanceChange: -2_039_280 - 5_017_701 }, tx().accountData[1]] }), W)!;
    expect(d.has(WSOL)).toBe(false);
  });

  it("ignores a transaction that failed on chain", () => {
    expect(walletDeltas(tx({ transactionError: { InstructionError: [0, "Custom"] } }), W)).toBeNull();
  });
});
