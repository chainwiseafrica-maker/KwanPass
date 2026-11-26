import { describe, expect, it } from "vitest";
import { explainError } from "./errors.js";
import { spentToday, type HistoryEntry } from "./history.js";

describe("contract errors and daily spend", () => {
  it("turns fare-engine codes into short sentences", () => {
    expect(explainError(new Error('HostError: Error(Contract, #3)'), "fare")).toMatch(/blocked/);
    expect(explainError("simulation failed Error(Contract, #5)", "fare")).toMatch(/enough KGHS/);
    expect(explainError("Error(Contract, #4)", "payment")).toMatch(/daily fare cap/);
    expect(explainError("Error(Contract, #9)", "fare")).toMatch(/not registered/);
  });

  it("sums today's bus and train charges and leaves taxi out of the cap", () => {
    const now = Date.parse("2026-11-26T12:00:00Z");
    const entries: HistoryEntry[] = [
      { kind: "bus", amount: 50_000_000n, txHash: "a", at: "2026-11-26T08:00:00Z", discounted: false },
      { kind: "train", amount: 40_000_000n, txHash: "b", at: "2026-11-26T08:10:00Z", discounted: true },
      { kind: "taxi", amount: 216_000_000n, txHash: "e", at: "2026-11-26T09:00:00Z", discounted: false },
      { kind: "topup", amount: 500_000_000n, txHash: "c", at: "2026-11-26T07:00:00Z", discounted: false },
      { kind: "taxi", amount: 10_000_000n, txHash: "d", at: "2026-11-25T08:00:00Z", discounted: false },
    ];
    expect(spentToday(entries, now)).toBe(90_000_000n);
  });
});
