import { describe, it, expect } from "vitest";
import {
  computeLineTotal,
  computeUnitPriceFromSubtotal,
  roundUnitPrice,
} from "./decimal.js";

describe("decimal unit price & subtotal helpers", () => {
  it("preserves exact Rupiah total for 364.694 / 3 without +1 Rp rounding drift", () => {
    const unit = computeUnitPriceFromSubtotal(364_694, 3);
    expect(unit).toBe(121_564.6667);
    expect(computeLineTotal(3, unit)).toBe(364_694);
  });

  it("handles exact division and explicit subtotal cleanly", () => {
    expect(roundUnitPrice(100_000)).toBe(100_000);
    expect(computeUnitPriceFromSubtotal(1_000_000, 7)).toBe(142_857.1429);
    expect(computeLineTotal(7, 142_857.1429)).toBe(1_000_000);
    expect(computeLineTotal(3, 121_565, 0, 364_694)).toBe(364_694);
  });
});
