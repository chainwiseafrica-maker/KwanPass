import { describe, expect, it } from "vitest";
import { ECONOMICS } from "@kwanpass/clients";
import { capLeft, capShare } from "./cap-progress";

describe("daily cap meter", () => {
  const cap = ECONOMICS.dailyCap;

  it("starts empty and fills with bus and train spend only", () => {
    expect(capShare(0n, cap)).toBe(0);
    expect(capLeft(0n, cap)).toBe(cap);
    expect(capShare(ECONOMICS.busFare, cap)).toBe(25);
    expect(capLeft(ECONOMICS.busFare, cap)).toBe(150_000_000n);
  });

  it("stops at the cap when the allowance is spent", () => {
    const spent = ECONOMICS.busFare + 40_000_000n + ECONOMICS.busFare;
    expect(spent).toBe(140_000_000n);
    expect(capShare(spent, cap)).toBe(70);
    expect(capShare(cap, cap)).toBe(100);
    expect(capShare(cap + 1n, cap)).toBe(100);
    expect(capLeft(cap, cap)).toBe(0n);
  });
});
