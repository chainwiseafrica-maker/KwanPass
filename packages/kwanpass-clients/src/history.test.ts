import { describe, expect, it } from "vitest";
import { summarizeToday, utcMidnightMs, type LedgerActivity } from "./history.js";

describe("ops day summary", () => {
  it("counts today's bus, discounted train, and taxi, and sums the split", () => {
    const events: LedgerActivity[] = [
      { name: "tap", at: "2026-11-26T08:00:00Z", txHash: "a", mode: 1, amount: 50_000_000n, discounted: false, card: 1n },
      { name: "tap", at: "2026-11-26T08:05:00Z", txHash: "a", mode: 2, amount: 40_000_000n, discounted: true, card: 1n },
      { name: "taxi", at: "2026-11-26T09:00:00Z", txHash: "b", amount: 216_000_000n, discounted: false },
      {
        name: "settle",
        at: "2026-11-26T08:05:00Z",
        txHash: "a",
        amount: 90_000_000n,
        discounted: false,
        operatorAmount: 87_750_000n,
        driverAmount: 0n,
        unionAmount: 900_000n,
        platformAmount: 1_350_000n,
      },
      { name: "tap", at: "2026-11-25T08:00:00Z", txHash: "c", mode: 1, amount: 50_000_000n, discounted: false },
    ];
    const day = Math.floor(Date.parse("2026-11-26T12:00:00Z") / 86_400_000);
    const summary = summarizeToday(events, day, 80_000_000n);
    expect(summary.busTaps).toBe(1);
    expect(summary.trainTaps).toBe(1);
    expect(summary.taxiTrips).toBe(1);
    expect(summary.revenue).toBe(306_000_000n);
    expect(summary.discountCount).toBe(1);
    expect(summary.discountValue).toBe(40_000_000n);
    expect(summary.operator).toBe(87_750_000n);
    expect(summary.union + summary.platform).toBe(2_250_000n);
  });

  it("uses UTC midnight as the start of the day", () => {
    expect(utcMidnightMs(Date.parse("2026-11-27T12:10:00Z"))).toBe(Date.parse("2026-11-27T00:00:00Z"));
    expect(utcMidnightMs(Date.parse("2026-11-27T00:00:00Z"))).toBe(Date.parse("2026-11-27T00:00:00Z"));
  });
});
