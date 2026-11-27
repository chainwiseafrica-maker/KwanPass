import { describe, expect, it } from "vitest";
import { formatHero, formatMoney, formatWhen } from "./display";

describe("formatHero", () => {
  it("rounds the card balance to two decimals", () => {
    expect(formatHero(50_000_000n)).toBe("5.00");
    expect(formatHero(653_996_932n)).toBe("65.40");
    expect(formatHero(0n)).toBe("0.00");
    expect(formatHero(-12_500_000n)).toBe("-1.25");
  });

  it("prefixes the cedi code", () => {
    expect(formatMoney(50_000_000n)).toBe("GHS 5.00");
  });

  it("formats a ledger time in UTC", () => {
    expect(formatWhen("2026-11-27T12:02:00.000Z")).toBe("27 Nov, 12:02");
    expect(formatWhen("not-a-date")).toBe("");
  });
});
