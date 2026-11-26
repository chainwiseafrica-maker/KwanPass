import { describe, expect, it } from "vitest";
import { accumulateSample, haversineMetres, waitSecondsForSegment, wholeMetres } from "./geo.js";

describe("haversine and waiting time", () => {
  it("returns zero for the same point and is symmetric", () => {
    const accra = { lat: 5.6037, lon: -0.187 };
    expect(haversineMetres(accra, accra)).toBe(0);
    const other = { lat: 5.65, lon: -0.2 };
    expect(haversineMetres(accra, other)).toBeCloseTo(haversineMetres(other, accra), 6);
  });

  it("measures one degree of longitude at the equator", () => {
    expect(haversineMetres({ lat: 0, lon: 0 }, { lat: 0, lon: 1 })).toBeCloseTo(111_194.93, 0);
  });

  it("counts time as waiting only under 5 km/h", () => {
    const exactlyFive = (5 / 3.6) * 10;
    expect(waitSecondsForSegment(10, 10)).toBe(10);
    expect(waitSecondsForSegment(20, 10)).toBe(0);
    expect(waitSecondsForSegment(exactlyFive, 10)).toBe(0);
    expect(waitSecondsForSegment(exactlyFive - 0.01, 10)).toBe(10);
    expect(waitSecondsForSegment(100, 0)).toBe(0);
  });

  it("accumulates distance and waiting across samples", () => {
    const start = { atMs: 0, lat: 0, lon: 0 };
    const next = { atMs: 10_000, lat: 0, lon: 0.00001 };
    const totals = accumulateSample(start, next, { distanceMetres: 0, waitSeconds: 0 });
    expect(totals.distanceMetres).toBeGreaterThan(0);
    expect(totals.distanceMetres).toBeLessThan(5);
    expect(totals.waitSeconds).toBe(10);
    expect(wholeMetres(totals.distanceMetres)).toBe(1);
  });
});
