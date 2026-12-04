import { describe, expect, it } from "vitest";
import { inr, inrShort } from "./format";

describe("rupee formats", () => {
  it("writes Indian digit grouping, and short lakh/crore amounts for phone tables", () => {
    expect(inr(1834319.4)).toBe("₹18,34,319");
    expect(inr(-0.2)).toBe("₹0");
    expect(inrShort(99_999)).toBe("₹99,999"); // exact below a lakh
    expect(inrShort(1_834_319)).toBe("₹18.3L");
    expect(inrShort(18_769_211)).toBe("₹1.9Cr");
    expect(inrShort(-1_834_319)).toBe("-₹18.3L");
  });
});
