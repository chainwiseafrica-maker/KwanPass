import { describe, expect, it } from "vitest";
import { formatGhs, parseGhs, STROOPS_PER_GHS } from "./amounts.js";

describe("KGHS amounts", () => {
  it("formats whole cedis and sub-cedi stroops", () => {
    expect(formatGhs(50_000_000n)).toBe("5.00");
    expect(formatGhs(106_000_000n)).toBe("10.60");
    expect(formatGhs(5_000_000n)).toBe("0.50");
    expect(formatGhs(1n)).toBe("0.0000001");
    expect(formatGhs(0n)).toBe("0.00");
  });

  it("parses up to 7 decimal places into stroops", () => {
    expect(parseGhs("5")).toBe(50_000_000n);
    expect(parseGhs("5.00")).toBe(5n * STROOPS_PER_GHS);
    expect(parseGhs("10.6")).toBe(106_000_000n);
    expect(parseGhs("0.50")).toBe(5_000_000n);
    expect(parseGhs("0.0000001")).toBe(1n);
  });

  it("rejects floats, extra decimals, and blank input", () => {
    expect(() => parseGhs("1.12345678")).toThrow(/5\.00/);
    expect(() => parseGhs("1e2")).toThrow(/5\.00/);
    expect(() => parseGhs("")).toThrow(/5\.00/);
    expect(() => parseGhs("-1")).toThrow(/5\.00/);
  });

  it("round-trips a formatted amount", () => {
    expect(parseGhs(formatGhs(216_000_000n))).toBe(216_000_000n);
  });
});
