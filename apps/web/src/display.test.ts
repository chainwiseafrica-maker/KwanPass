import { describe, expect, it } from "vitest";
import { dayHeading, formatClock, formatHero, formatMoney, formatMoneyShort, formatWhen, groupByDay } from "./display";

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

describe("day grouping", () => {
  const now = Date.parse("2026-11-28T10:00:00Z");
  it("names today and yesterday and dates the rest", () => {
    expect(dayHeading(Math.floor(now / 86_400_000), now)).toBe("Today");
    expect(dayHeading(Math.floor(now / 86_400_000) - 1, now)).toBe("Yesterday");
    expect(dayHeading(Math.floor(Date.parse("2026-11-25T00:00:00Z") / 86_400_000), now)).toBe("Wed 25 Nov");
  });
  it("groups newest-first entries by UTC day and keeps order", () => {
    const groups = groupByDay(
      [{ at: "2026-11-28T09:00:00Z" }, { at: "2026-11-28T01:00:00Z" }, { at: "2026-11-27T23:59:00Z" }, { at: "bad" }],
      now,
    );
    expect(groups.map((group) => [group.heading, group.items.length])).toEqual([["Today", 2], ["Yesterday", 1]]);
  });
  it("shows the ledger clock in UTC", () => {
    expect(formatClock("2026-11-28T09:05:00Z")).toBe("09:05");
  });
});

describe("formatMoneyShort", () => {
  it("shows dashboard amounts to two decimals", () => {
    expect(formatMoneyShort(303_225_000n)).toBe("GHS 30.32");
    expect(formatMoneyShort(17_505_000n)).toBe("GHS 1.75");
    expect(formatMoneyShort(11_670_000n)).toBe("GHS 1.17");
    expect(formatMoneyShort(0n)).toBe("GHS 0.00");
  });
});
