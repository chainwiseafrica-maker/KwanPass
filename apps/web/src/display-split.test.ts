import { describe, expect, it } from "vitest";
import { BUS_SPLIT, splitFare } from "@kwanpass/clients";
import { formatSplitParts } from "./display";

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
    const pesewas = parts.reduce((sum, row) => {
      const [, whole, frac] = /^GHS (\d+)\.(\d{2})$/.exec(row.text)!;
      return sum + Number(whole) * 100 + Number(frac);
    }, 0);
    expect(pesewas).toBe(500);
  });
});
