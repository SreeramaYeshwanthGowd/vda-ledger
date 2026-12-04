import { describe, expect, it } from "vitest";
import { addressProblem, isAddress } from "./address";

const WALLET = "BhBRmCozjt62kQhuKEn8cKKhdN3MrYbR6GJkXN4Seodv";
const TX = "3ZeEhpwocXKXRAnW1QWCXh4rLcXhrsJG7psa7UsKuHaKidmLjJeGE9UM7W7k9XQxvS6UaZEsbLqVuppv5dtbL53F";

describe("addressProblem", () => {
  it("accepts a real address, with spaces around it from a careless paste", () => {
    expect(isAddress(WALLET)).toBe(true);
    expect(addressProblem(WALLET)).toBeNull();
    expect(addressProblem(`  ${WALLET}\n`)).toBeNull();
  });

  it("names the usual mix-ups instead of a generic error", () => {
    expect(addressProblem("")).toMatch(/Paste a Solana wallet address/);
    expect(addressProblem("0x52908400098527886E0F7030069857D2E4169EE7")).toMatch(/Ethereum-style/);
    expect(addressProblem("toly.sol")).toMatch(/\.sol name/);
    expect(addressProblem(TX)).toMatch(/transaction ID/);
    expect(addressProblem(`${WALLET} ${WALLET}`)).toMatch(/one address per box/);
    expect(addressProblem("hello")).toMatch(/too short/);
    expect(addressProblem(WALLET.slice(0, -3))).toMatch(/cut short/);
    expect(addressProblem(WALLET.replace("B", "0"))).toMatch(/never contain 0/);
  });

  it("says where to copy the address from when it's close but wrong", () => {
    for (const bad of ["hello", "toly.sol", TX, WALLET.slice(0, -3), WALLET.replace("B", "0")]) {
      expect(addressProblem(bad)).toMatch(/tap your account name/);
    }
  });
});
