import { describe, expect, it } from "vitest";
import bs58 from "bs58";
import { count, fyOptions, inr, inr2, inrShort, niceDate, qty, shortAddr } from "../format";
import { addressProblem, isAddress } from "../address";

// Golden fixtures for rupee formatting (Indian lakh/crore grouping) and wallet-address checks.

describe("golden: rupee formats", () => {
  it("groups digits the Indian way: thousands, then lakhs and crores in twos", () => {
    expect(inr(0)).toBe("₹0");
    expect(inr(999)).toBe("₹999");
    expect(inr(1000)).toBe("₹1,000");
    expect(inr(100000)).toBe("₹1,00,000");
    expect(inr(572308)).toBe("₹5,72,308");
    expect(inr(18769211)).toBe("₹1,87,69,211");
    expect(inr(4992.4)).toBe("₹4,992");
    expect(inr(4992.5)).toBe("₹4,993");
    expect(inr(-3299883)).toBe("-₹32,99,883");
    expect(inr(-0.4)).toBe("₹0");
    expect(inr2(1234.5)).toBe("₹1,234.50");
  });

  it("shortens to lakhs (L) and crores (Cr) only from ₹1,00,000", () => {
    expect(inrShort(99999)).toBe("₹99,999");
    expect(inrShort(100000)).toBe("₹1L");
    expect(inrShort(572308)).toBe("₹5.72L");
    expect(inrShort(10000000)).toBe("₹1Cr");
    expect(inrShort(18769211)).toBe("₹1.88Cr");
  });

  it("writes amounts, dates, addresses, counts and year options", () => {
    expect(qty(1332)).toBe("1,332");
    expect(qty(31784156.49)).toBe("3,17,84,156.49");
    expect(niceDate("2026-12-15")).toBe("15 Dec 2026");
    expect(shortAddr("H4osqQzpS9NMywUemGAdytntePEtP1ZvSrsSoW1bVRRC")).toBe("H4os…VRRC");
    expect(count(1, "swap")).toBe("1 swap");
    expect(count(1332, "swap")).toBe("1,332 swaps");
    expect(count(0, "token")).toBe("0 tokens");
    expect(fyOptions("2026-27", 3)).toEqual(["2026-27", "2025-26", "2024-25"]);
    expect(fyOptions("2099-00", 2)).toEqual(["2099-00", "2098-99"]);
  });
});

describe("golden: wallet address checks", () => {
  const W = "H4osqQzpS9NMywUemGAdytntePEtP1ZvSrsSoW1bVRRC";
  it("accepts a 32-byte base58 address, with spaces around it", () => {
    expect(isAddress(W)).toBe(true);
    expect(isAddress("11111111111111111111111111111111")).toBe(true); // the system program: 32 zero bytes
    expect(addressProblem(`  ${W} `)).toBeNull();
  });

  it("names each usual mix-up", () => {
    expect(addressProblem("")).toBe("Paste a Solana wallet address, or try one of the sample wallets.");
    expect(addressProblem("0x52908400098527886E0F7030069857D2E4169EE7")).toMatch(/^That's an Ethereum-style address/);
    expect(addressProblem("toly.sol")).toMatch(/^That's a \.sol name/);
    expect(addressProblem(`${W} ${W}`)).toMatch(/^Paste one address per box/);
    expect(addressProblem("H4osqQzpS9")).toMatch(/^That's too short/);
    expect(addressProblem(bs58.encode(new Uint8Array(64).fill(7)))).toMatch(/^That's a transaction ID, not a wallet address\./);
    expect(addressProblem(`${W.slice(0, 40)}0OIl`)).toMatch(/never contain 0 \(zero\), O, I or l/);
    expect(addressProblem(`${W}A`)).toMatch(/^That address looks cut short or has extra characters/);
  });
});
