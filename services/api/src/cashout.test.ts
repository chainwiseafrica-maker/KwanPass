import { describe, expect, it } from "vitest";
import { cashoutAmountError } from "./cashout.js";

describe("cash-out amount", () => {
  const pending = 96_915_0000n;

  it("accepts the pending balance and rejects anything else", () => {
    expect(cashoutAmountError(pending, pending)).toBeNull();
    expect(cashoutAmountError(0n, pending)).toMatch(/greater than zero/);
    expect(cashoutAmountError(pending + 1n, pending)).toMatch(/above the pending balance/);
    expect(cashoutAmountError(1n, pending)).toMatch(/full pending balance/);
  });
});
