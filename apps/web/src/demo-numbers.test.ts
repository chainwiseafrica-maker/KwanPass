import { describe, expect, it } from "vitest";
import { ECONOMICS, quoteTaxiFare, quoteTrainFare } from "@kwanpass/clients";

describe("demo ride numbers", () => {
  it("quotes 21.60 KGHS for 3.2 km and 4 minutes of waiting", () => {
    expect(quoteTaxiFare(ECONOMICS.taxi, 3200, 240)).toBe(216_000_000n);
    const taps = ECONOMICS.busFare + quoteTrainFare(ECONOMICS.trainFare, ECONOMICS.discountBps, true);
    expect(taps).toBe(90_000_000n);
    expect(taps).toBeLessThanOrEqual(ECONOMICS.dailyCap);
  });
});
