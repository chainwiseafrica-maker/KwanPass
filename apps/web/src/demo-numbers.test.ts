import { describe, expect, it } from "vitest";
import { ECONOMICS, quoteTaxiFare, quoteTrainFare } from "@kwanpass/clients";

describe("demo ride numbers", () => {
  it("keeps the indoor 3.2 km quote and a payable hop distinct", () => {
    expect(quoteTaxiFare(ECONOMICS.taxi, 3200, 240)).toBe(216_000_000n);
    const afterTaps = ECONOMICS.busFare + quoteTrainFare(ECONOMICS.trainFare, ECONOMICS.discountBps, true);
    const hop = quoteTaxiFare(ECONOMICS.taxi, 300, 0);
    expect(afterTaps + hop).toBeLessThanOrEqual(ECONOMICS.dailyCap);
    expect(afterTaps + quoteTaxiFare(ECONOMICS.taxi, 3200, 240)).toBeGreaterThan(ECONOMICS.dailyCap);
  });
});
