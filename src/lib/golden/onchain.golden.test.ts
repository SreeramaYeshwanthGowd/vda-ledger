import { describe, expect, it } from "vitest";
import { walletDeltas, type HeliusTx } from "../onchain";

// Golden fixture for the chain repair's reading of one transaction (Helius parsed-transaction shape): the wallet's net
// change per mint, the network fee added back (it isn't part of the trade), SOL and wrapped SOL together, and a few
// thousandths of a SOL next to a token swap treated as rent or dust, not as a leg.

const W = "H4osqQzpS9NMywUemGAdytntePEtP1ZvSrsSoW1bVRRC";
const WSOL = "So11111111111111111111111111111111111111112";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const BONK = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
const tokenChange = (userAccount: string, mint: string, raw: string, decimals: number) => ({ userAccount, mint, rawTokenAmount: { tokenAmount: raw, decimals } });
const tx = (over: Partial<HeliusTx>): HeliusTx => ({ signature: "s", fee: 5000, feePayer: W, transactionError: null, accountData: [], ...over });

describe("golden: one transaction's effect on a wallet", () => {
  it("1 SOL for 150.5 USDC, fee 0.000005 SOL paid by the wallet: -1 SOL, +150.5 USDC", () => {
    const d = walletDeltas(tx({ accountData: [{ account: W, nativeBalanceChange: -1_000_005_000, tokenBalanceChanges: [] }, { account: "ata", nativeBalanceChange: 0, tokenBalanceChanges: [tokenChange(W, USDC, "150500000", 6)] }] }), W)!;
    expect([...d.keys()].sort()).toEqual([USDC, WSOL].sort());
    expect(d.get(WSOL)).toBeCloseTo(-1, 9);
    expect(d.get(USDC)).toBe(150.5);
  });

  it("wrapped SOL and native SOL add up under one mint", () => {
    const d = walletDeltas(
      tx({
        feePayer: "someone else",
        accountData: [
          { account: W, nativeBalanceChange: -500_000_000, tokenBalanceChanges: [] },
          { account: "wsol-ata", nativeBalanceChange: 0, tokenBalanceChanges: [tokenChange(W, WSOL, "-250000000", 9), tokenChange(W, BONK, "1000000", 5)] },
        ],
      }),
      W,
    )!;
    expect(d.get(WSOL)).toBeCloseTo(-0.75, 9);
    expect(d.get(BONK)).toBe(10);
  });

  it("token for token with 0.00204 SOL of rent: the SOL change isn't a leg", () => {
    const d = walletDeltas(
      tx({ accountData: [{ account: W, nativeBalanceChange: -2_044_280, tokenBalanceChanges: [tokenChange(W, USDC, "-10000000", 6), tokenChange(W, BONK, "2500000000", 5)] }] }),
      W,
    )!;
    expect(Object.fromEntries(d)).toEqual({ [USDC]: -10, [BONK]: 25000 });
  });

  it("a small SOL change on its own is kept; a failed transaction is null; another wallet's changes are ignored", () => {
    expect(Object.fromEntries(walletDeltas(tx({ feePayer: "x", accountData: [{ account: W, nativeBalanceChange: 1_000_000, tokenBalanceChanges: [] }] }), W)!)).toEqual({ [WSOL]: 0.001 });
    expect(walletDeltas(tx({ transactionError: { InstructionError: [0, "Custom"] } }), W)).toBeNull();
    expect(walletDeltas(tx({ feePayer: "x", accountData: [{ account: "x", nativeBalanceChange: -5, tokenBalanceChanges: [tokenChange("x", USDC, "1", 6)] }] }), W)!.size).toBe(0);
  });
});
