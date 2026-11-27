import { describe, expect, it } from "vitest";
import { barPercent } from "./SettlementSplit";

describe("settlement bar width", () => {
  it("matches each leg's share of the fare", () => {
    expect(barPercent(975n, 1000n)).toBe(97.5);
    expect(barPercent(10n, 1000n)).toBe(1);
    expect(barPercent(15n, 1000n)).toBe(1.5);
    expect(barPercent(0n, 1000n)).toBe(0);
    expect(barPercent(10n, 0n)).toBe(0);
  });
});
