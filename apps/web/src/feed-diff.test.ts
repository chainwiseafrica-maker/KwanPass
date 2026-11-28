import { describe, expect, it } from "vitest";
import { newRowIds, rowId } from "./feed-diff";

const row = (txHash: string, name = "tap", at = "2026-11-28T09:00:00Z", card?: bigint) => ({ txHash, name, at, card });

describe("feed highlight", () => {
  it("treats the first read as the baseline", () => {
    expect(newRowIds(null, [row("a"), row("b")]).added.size).toBe(0);
  });
  it("marks only rows that were not there on the last read", () => {
    const first = newRowIds(null, [row("a")]);
    const next = newRowIds(first.ids, [row("b"), row("a")]);
    expect([...next.added]).toEqual([rowId(row("b"))]);
  });
  it("keeps two events from one transaction apart", () => {
    expect(rowId(row("a", "tap", "t", 1n))).not.toBe(rowId(row("a", "settle", "t", 1n)));
  });
});
