import { describe, expect, it } from "vitest";
import { BUS_SPLIT, TAXI_SPLIT, splitFare } from "@kwanpass/clients";
import { formatSplitParts } from "./display";

function pesewasOf(parts: { text: string }[]): number {
  return parts.reduce((sum, row) => {
    const [, whole, frac] = /^GHS (\d+)\.(\d{2})$/.exec(row.text)!;
    return sum + Number(whole) * 100 + Number(frac);
  }, 0);
}

describe("settlement display parts", () => {
  it("prints a GHS 5.00 bus row that sums to 5.00, not 5.01", () => {
    const fare = 50_000_000n;
    const split = splitFare(fare, BUS_SPLIT);
    const parts = formatSplitParts(
      [
        ["Operator", split.operator],
        ["Union", split.union],
        ["Platform", split.platform],
      ],
      fare,
    );
    expect(parts.map((row) => row.text)).toEqual(["GHS 4.88", "GHS 0.05", "GHS 0.07"]);
    expect(pesewasOf(parts)).toBe(500);
  });

  it("keeps aggregated operator/driver/union/platform totals equal to the fares", () => {
    const bus = 50_000_000n;
    const train = 130_000_000n;
    const taxi = 10_000_000n;
    const busSplit = splitFare(bus, BUS_SPLIT);
    const trainSplit = splitFare(train, BUS_SPLIT);
    const taxiSplit = splitFare(taxi, TAXI_SPLIT);
    const totals = {
      operator: busSplit.operator + trainSplit.operator,
      driver: taxiSplit.operator + taxiSplit.driver,
      union: busSplit.union + trainSplit.union + taxiSplit.union,
      platform: busSplit.platform + trainSplit.platform + taxiSplit.platform,
      fare: bus + train + taxi,
    };
    const shown = formatSplitParts(
      [
        ["Operator", totals.operator],
        ["Driver", totals.driver],
        ["Union", totals.union],
        ["Platform", totals.platform],
      ],
      totals.fare,
    );
    expect(pesewasOf(shown)).toBe(Number(totals.fare / 100_000n));
  });
});
