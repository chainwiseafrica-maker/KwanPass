import { describe, expect, it } from "vitest";
import { hasPitchRoom, nextDemoCard } from "./fresh-card";

describe("fresh demo cards", () => {
  it("keeps room for a bus tap and a half-price train tap", () => {
    expect(hasPitchRoom(0n, 200_000_000n, 50_000_000n, 80_000_000n, 5_000)).toBe(true);
    expect(hasPitchRoom(110_000_000n, 200_000_000n, 50_000_000n, 80_000_000n, 5_000)).toBe(true);
    expect(hasPitchRoom(120_000_000n, 200_000_000n, 50_000_000n, 80_000_000n, 5_000)).toBe(false);
  });

  it("walks forward through the demo range and then wraps", () => {
    expect(nextDemoCard(1001)[0]).toBe(1002);
    expect(nextDemoCard(1040)[0]).toBe(1001);
    expect(nextDemoCard(1038)).toEqual([1039, 1040, ...Array.from({ length: 38 }, (_, index) => 1001 + index)]);
  });
});
