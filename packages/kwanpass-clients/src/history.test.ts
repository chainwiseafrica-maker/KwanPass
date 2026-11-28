import { describe, expect, it } from "vitest";
import { driverEarningsByDay, revenueByDay, summarizeToday, utcMidnightMs, type LedgerActivity } from "./history.js";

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

describe("driver earnings by day", () => {
  const driver = "GDRIVER";
  const settle = (at: string, share: bigint, who = driver, instant = true): LedgerActivity => ({
    name: "settle", at, txHash: at, amount: 0n, discounted: false, driver: who, instant, driverAmount: share,
  });
  it("sums the driver's instant payouts per UTC day and keeps empty days", () => {
    const now = Date.parse("2026-11-28T10:00:00Z");
    const rows = driverEarningsByDay(
      [
        settle("2026-11-28T08:00:00Z", 9_000_000n),
        settle("2026-11-28T09:00:00Z", 18_000_000n),
        settle("2026-11-26T09:00:00Z", 4_000_000n),
        settle("2026-11-28T09:30:00Z", 99n, "GOTHER"),
        settle("2026-11-28T09:40:00Z", 77n, driver, false),
        settle("2026-11-01T09:00:00Z", 55n),
      ],
      driver,
      now,
      7,
    );
    expect(rows).toHaveLength(7);
    expect(rows[6].earned).toBe(27_000_000n);
    expect(rows[6].trips).toBe(2);
    expect(rows[4].earned).toBe(4_000_000n);
    expect(rows[5].earned).toBe(0n);
    expect(rows[0].date).toBe("2026-11-22T00:00:00.000Z");
  });
});

describe("revenue by day", () => {
  it("adds taps and taxi trips per UTC day and ignores payouts and top-ups", () => {
    const now = Date.parse("2026-11-28T10:00:00Z");
    const rows = revenueByDay(
      [
        { name: "tap", at: "2026-11-28T08:00:00Z", txHash: "a", mode: 1, amount: 50_000_000n, discounted: false },
        { name: "taxi", at: "2026-11-27T08:00:00Z", txHash: "b", amount: 100_000_000n, discounted: false },
        { name: "topup", at: "2026-11-27T08:00:00Z", txHash: "c", amount: 999n, discounted: false },
        { name: "settle", at: "2026-11-27T08:00:00Z", txHash: "b", amount: 100_000_000n, discounted: false },
      ],
      now,
      3,
    );
    expect(rows.map((row) => [row.earned, row.trips])).toEqual([[0n, 0], [100_000_000n, 1], [50_000_000n, 1]]);
  });
});
