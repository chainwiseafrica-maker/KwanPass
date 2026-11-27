import { describe, expect, it } from "vitest";
import { chooseFreshCard, hasPitchRoom, hasRideBalance, nextDemoCard, presentCapError } from "./fresh-card";

describe("fresh demo cards", () => {
  it("requires a balance that covers a bus and a discounted train", () => {
    expect(hasRideBalance(90_000_000n, 50_000_000n, 80_000_000n, 5_000)).toBe(true);
    expect(hasRideBalance(89_999_999n, 50_000_000n, 80_000_000n, 5_000)).toBe(false);
    expect(hasRideBalance(0n, 50_000_000n, 80_000_000n, 5_000)).toBe(false);
  });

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

  it("checks every demo card and stops at the first one with room", async () => {
    const seen: number[] = [];
    const choice = await chooseFreshCard(1001, async (card) => {
      seen.push(card);
      return card === 1006;
    });
    expect(choice).toEqual({ card: 1006, from: 1001, switched: true, exhausted: false });
    expect(seen[0]).toBe(1001);
    expect(seen).toContain(1006);
    expect(seen.some((id) => id > 1008)).toBe(false);
  });

  it("reports exhaustion only after cards 1001 through 1040", async () => {
    const seen: number[] = [];
    const choice = await chooseFreshCard(1038, async (card) => {
      seen.push(card);
      return false;
    });
    expect(choice.exhausted).toBe(true);
    expect(choice.switched).toBe(false);
    expect(new Set(seen).size).toBe(40);
    expect(Math.min(...seen)).toBe(1001);
    expect(Math.max(...seen)).toBe(1040);
  });

  it("keeps the current card when it still has room", async () => {
    const choice = await chooseFreshCard(1004, async () => true);
    expect(choice).toEqual({ card: 1004, from: 1004, switched: false, exhausted: false });
  });

  it("replaces the raw cap error", () => {
    expect(presentCapError("Daily cap reached")).toMatch(/00:00 UTC/);
    expect(presentCapError("Daily cap reached")).not.toBe("Daily cap reached");
    expect(presentCapError("Low balance")).toBe("Low balance");
  });
});
