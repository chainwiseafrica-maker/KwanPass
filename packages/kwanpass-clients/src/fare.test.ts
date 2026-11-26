import { describe, expect, it } from "vitest";
import {
  ECONOMICS,
  quoteTaxiFare,
  quoteTrainFare,
  splitFare,
  taxiDriverCredit,
  BUS_SPLIT,
  TAXI_SPLIT,
} from "./fare.js";

describe("fare quote mirror", () => {
  it("matches the contract for 200 metres and no waiting", () => {
    expect(quoteTaxiFare(ECONOMICS.taxi, 200, 0)).toBe(106_000_000n);
  });

  it("prices the indoor 3.2 km / 4 min ride", () => {
    expect(quoteTaxiFare(ECONOMICS.taxi, 3_200, 240)).toBe(216_000_000n);
  });

  it("truncates partial kilometres and partial minutes toward zero", () => {
    expect(quoteTaxiFare(ECONOMICS.taxi, 999, 0) - ECONOMICS.taxi.base).toBe(29_970_000n);
    expect(quoteTaxiFare(ECONOMICS.taxi, 0, 59) - ECONOMICS.taxi.base).toBe(4_916_666n);
  });

  it("halves the train fare inside the bus window", () => {
    expect(quoteTrainFare(ECONOMICS.trainFare, ECONOMICS.discountBps, true)).toBe(40_000_000n);
    expect(quoteTrainFare(ECONOMICS.trainFare, ECONOMICS.discountBps, false)).toBe(80_000_000n);
  });

  it("gives rounding dust to the operator leg and keeps the sum exact", () => {
    const odd = splitFare(1n, TAXI_SPLIT);
    expect(odd).toEqual({ operator: 1n, driver: 0n, union: 0n, platform: 0n });
    const taxi = splitFare(106_000_000n, TAXI_SPLIT);
    expect(taxi.driver).toBe(103_350_000n);
    expect(taxi.operator + taxi.driver + taxi.union + taxi.platform).toBe(106_000_000n);
    expect(taxiDriverCredit(106_000_000n)).toBe(103_350_000n);
    const bus = splitFare(50_000_000n, BUS_SPLIT);
    expect(bus).toEqual({ operator: 48_750_000n, driver: 0n, union: 500_000n, platform: 750_000n });
    expect(bus.operator).toBeGreaterThan((50_000_000n * 9_000n) / 10_000n);
  });

  it("keeps a 300 metre hop on the shared formula", () => {
    expect(quoteTaxiFare(ECONOMICS.taxi, 300, 0)).toBe(109_000_000n);
  });
});
