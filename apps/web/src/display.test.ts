import { describe, expect, it } from "vitest";
import { formatHero } from "./display";

describe("formatHero", () => {
  it("rounds the card balance to two decimals", () => {
    expect(formatHero(50_000_000n)).toBe("5.00");
    expect(formatHero(653_996_932n)).toBe("65.40");
    expect(formatHero(0n)).toBe("0.00");
    expect(formatHero(-12_500_000n)).toBe("-1.25");
  });
});
