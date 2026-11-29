import { describe, expect, it } from "vitest";
import { confirmTransaction, TransactionFailed, type TxLookup } from "./sponsored.js";

function scripted(statuses: string[]): TxLookup & { calls: number } {
  const lookup = {
    calls: 0,
    async getTransaction() {
      const status = statuses[Math.min(lookup.calls, statuses.length - 1)];
      lookup.calls += 1;
      return status === "SUCCESS" ? { status, returnValue: undefined } : { status };
    },
  };
  return lookup;
}

describe("confirmTransaction", () => {
  it("polls getTransaction through NOT_FOUND and returns only on SUCCESS", async () => {
    let now = 0;
    const lookup = scripted(["NOT_FOUND", "NOT_FOUND", "SUCCESS"]);
    const confirmed = await confirmTransaction(lookup, "abc", {
      timeoutMs: 10_000,
      pollMs: 400,
      now: () => now,
      sleep: async (ms) => {
        now += ms;
      },
    });
    expect(confirmed.returnValue).toBeUndefined();
    expect(lookup.calls).toBe(3);
  });

  it("throws when getTransaction reports FAILED and does not return a simulated charge", async () => {
    const lookup = scripted(["FAILED"]);
    await expect(confirmTransaction(lookup, "dead", { timeoutMs: 5_000, now: () => 0, sleep: async () => undefined })).rejects.toMatchObject({
      name: "TransactionFailed",
      hash: "dead",
      outcome: "FAILED",
    });
    expect(lookup.calls).toBe(1);
  });

  it("throws on timeout while the hash is still missing", async () => {
    let now = 0;
    const lookup = scripted(["NOT_FOUND"]);
    const error = await confirmTransaction(lookup, "slow", {
      timeoutMs: 1_000,
      pollMs: 400,
      now: () => now,
      sleep: async (ms) => {
        now += ms;
      },
    }).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(TransactionFailed);
    expect(error).toMatchObject({ hash: "slow", outcome: "TIMEOUT" });
    expect(lookup.calls).toBeGreaterThan(1);
  });
});
