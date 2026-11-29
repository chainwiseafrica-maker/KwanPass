import { describe, expect, it } from "vitest";
import {
  MAX_BATCH,
  TAP_STATUS,
  applyBatchResults,
  chunkPending,
  beginWalletTap,
  decideOfflineTap,
  finishWalletTap,
  nextClientSeq,
  statusCode,
  statusLabel,
  terminalTapNote,
  type OfflineSnapshot,
  type OutboxRecord,
} from "./offline.js";

const rules = {
  dailyCap: 200_000_000n,
  busFare: 50_000_000n,
  trainFare: 80_000_000n,
  discountBps: 5_000,
  windowSecs: 3_600n,
};

function snapshot(cards: OfflineSnapshot["cards"], ledgerTime = 1_700_000_000n): OfflineSnapshot {
  return {
    fetchedAt: "2026-11-26T08:00:00.000Z",
    ledgerTime,
    maxBatch: MAX_BATCH,
    rules,
    cards,
  };
}

function card(balance = 1_000_000_000n, spent = 0n, lastBus = 0n, blocked = false) {
  return { balance, spent, blocked, lastBus };
}

describe("client_seq and chunks", () => {
  it("hands out 1, then each next integer", () => {
    expect(nextClientSeq(null)).toBe(1n);
    expect(nextClientSeq(1n)).toBe(2n);
    expect(nextClientSeq(40n)).toBe(41n);
    expect(() => nextClientSeq(-1n)).toThrow(/negative/);
  });
  it("reuses the in-flight wallet sequence for the same card and charges a new one after it settles", () => {
    const first = beginWalletTap(null, 1001n);
    expect(first.seq).toBe(1n);
    const retry = beginWalletTap(first.state, 1001n);
    expect(retry.seq).toBe(1n);
    const other = beginWalletTap(first.state, 1002n);
    expect(other.seq).toBe(2n);
    const settled = finishWalletTap(first.state, 1n);
    expect(settled.inflight).toBeNull();
    expect(beginWalletTap(settled, 1001n).seq).toBe(2n);
  });

  it("splits the outbox on MAX_BATCH and does not drop a remainder", () => {
    const items = Array.from({ length: MAX_BATCH * 2 + 1 }, (_, index) => index);
    const chunks = chunkPending(items, MAX_BATCH);
    expect(chunks).toHaveLength(3);
    expect(chunks[0]).toHaveLength(MAX_BATCH);
    expect(chunks[1]).toHaveLength(MAX_BATCH);
    expect(chunks[2]).toEqual([MAX_BATCH * 2]);
    expect(chunkPending([], MAX_BATCH)).toEqual([]);
    expect(chunkPending([1], 1)).toEqual([[1]]);
  });
});

describe("snapshot deduction", () => {
  it("charges a bus, then a discounted train, and blocks a third card locally", () => {
    const start = snapshot({
      "3101": card(),
      "3102": card(500_000_000n, 0n, 0n, true),
    });
    const bus = decideOfflineTap(start, 3101n, 1, 3);
    expect(bus.ok).toBe(true);
    expect(bus.queued).toBe(true);
    expect(bus.charged).toBe(50_000_000n);
    expect(bus.discounted).toBe(false);
    expect(bus.snapshot.cards["3101"].balance).toBe(950_000_000n);
    expect(bus.snapshot.cards["3101"].spent).toBe(50_000_000n);
    expect(bus.snapshot.cards["3101"].lastBus).toBe(start.ledgerTime);

    const train = decideOfflineTap(bus.snapshot, 3101n, 2, 3);
    expect(train.charged).toBe(40_000_000n);
    expect(train.discounted).toBe(true);
    expect(train.snapshot.cards["3101"].balance).toBe(910_000_000n);
    expect(train.snapshot.cards["3101"].spent).toBe(90_000_000n);

    const blocked = decideOfflineTap(train.snapshot, 3102n, 1, 1);
    expect(blocked.ok).toBe(false);
    expect(blocked.queued).toBe(false);
    expect(blocked.status).toBe(TAP_STATUS.Blocked);
    expect(blocked.snapshot.cards["3102"].balance).toBe(500_000_000n);
    expect(train.snapshot.cards["3101"].balance).toBe(910_000_000n);
  });

  it("does not let a card overspend the cached balance or the cap", () => {
    const low = decideOfflineTap(snapshot({ "1": card(10n) }), 1n, 1, 0);
    expect(low.status).toBe(TAP_STATUS.InsufficientBalance);
    expect(low.snapshot.cards["1"].balance).toBe(10n);
    expect(low.snapshot.cards["1"].spent).toBe(0n);

    const capped = decideOfflineTap(snapshot({ "1": card(1_000_000_000n, 200_000_000n) }), 1n, 1, 0);
    expect(capped.ok).toBe(true);
    expect(capped.queued).toBe(true);
    expect(capped.status).toBe(TAP_STATUS.Ok);
    expect(capped.charged).toBe(0n);
    expect(capped.snapshot.cards["1"].balance).toBe(1_000_000_000n);

    const tight = snapshot({ "1": card(1_000_000_000n, 170_000_000n) });
    const partial = decideOfflineTap(tight, 1n, 1, 0);
    expect(partial.charged).toBe(30_000_000n);
    expect(partial.snapshot.cards["1"].spent).toBe(200_000_000n);
    const next = decideOfflineTap(partial.snapshot, 1n, 1, 0);
    expect(next.ok).toBe(true);
    expect(next.queued).toBe(true);
    expect(next.status).toBe(TAP_STATUS.Ok);
    expect(next.charged).toBe(0n);
    expect(next.snapshot.cards["1"].balance).toBe(partial.snapshot.cards["1"].balance);
  });

  it("rejects an unknown card and a bad mode without editing the snapshot", () => {
    const start = snapshot({ "1": card() });
    const missing = decideOfflineTap(start, 99n, 1, 0);
    expect(missing.status).toBe(-1);
    expect(missing.snapshot).toBe(start);
    const bad = decideOfflineTap(start, 1n, 9, 0);
    expect(bad.status).toBe(TAP_STATUS.BadMode);
    expect(bad.snapshot.cards["1"].balance).toBe(1_000_000_000n);
  });

  it("charges a full train fare when the bus window has passed", () => {
    const start = snapshot({ "1": card(1_000_000_000n, 0n, 1_700_000_000n) }, 1_700_000_000n + 3_601n);
    const train = decideOfflineTap(start, 1n, 2, 4);
    expect(train.charged).toBe(80_000_000n);
    expect(train.discounted).toBe(false);
  });
});

describe("batch result mapping", () => {
  const pending: OutboxRecord[] = [
    { clientSeq: 1n, card: 3101n, mode: 1, km: 3, state: "pending", charged: 50_000_000n, discounted: false },
    { clientSeq: 2n, card: 3101n, mode: 2, km: 3, state: "pending", charged: 40_000_000n, discounted: true },
    { clientSeq: 3n, card: 3101n, mode: 1, km: 1, state: "synced", charged: 50_000_000n, discounted: false, txHash: "old", status: TAP_STATUS.Ok },
  ];

  it("maps by client_seq and leaves synced rows untouched", () => {
    const mapped = applyBatchResults(
      pending,
      [
        { clientSeq: 2n, status: TAP_STATUS.Ok, charged: 40_000_000n, discounted: true },
        { clientSeq: 1n, status: TAP_STATUS.Ok, charged: 50_000_000n, discounted: false },
      ],
      "abc",
    );
    expect(mapped[0]).toMatchObject({ state: "synced", status: TAP_STATUS.Ok, charged: 50_000_000n, txHash: "abc" });
    expect(mapped[1]).toMatchObject({ state: "synced", discounted: true, txHash: "abc" });
    expect(mapped[2]).toEqual(pending[2]);
  });

  it("treats a replayed Duplicate as already settled and does not add a fare", () => {
    const once = applyBatchResults(
      pending.slice(0, 2),
      [
        { clientSeq: 1n, status: TAP_STATUS.Ok, charged: 50_000_000n, discounted: false },
        { clientSeq: 2n, status: TAP_STATUS.Ok, charged: 40_000_000n, discounted: true },
      ],
      "abc",
    );
    const again = applyBatchResults(
      once,
      [
        { clientSeq: 1n, status: TAP_STATUS.Duplicate, charged: 0n, discounted: false },
        { clientSeq: 2n, status: TAP_STATUS.Duplicate, charged: 0n, discounted: false },
      ],
      "def",
    );
    expect(again[0]).toMatchObject({ state: "synced", charged: 50_000_000n, txHash: "abc", status: TAP_STATUS.Ok });
    expect(again[1].charged).toBe(40_000_000n);
    expect(again[1].txHash).toBe("abc");
  });

  it("keeps the local fare when a still-pending row comes back Duplicate", () => {
    const mapped = applyBatchResults(
      pending.slice(0, 1),
      [{ clientSeq: 1n, status: TAP_STATUS.Duplicate, charged: 0n, discounted: false }],
      "def",
    );
    expect(mapped[0]).toMatchObject({
      state: "synced",
      status: TAP_STATUS.Duplicate,
      charged: 50_000_000n,
      txHash: "def",
    });
  });

  it("keeps a pending row when its result is missing so a failed chunk can retry", () => {
    const mapped = applyBatchResults(pending.slice(0, 2), [], "abc");
    expect(mapped.every((item) => item.state === "pending")).toBe(true);
  });

  it("names the pitch errors", () => {
    expect(statusLabel(TAP_STATUS.Duplicate)).toBe("Duplicate tap");
    expect(statusLabel(TAP_STATUS.Blocked)).toBe("Card blocked");
    expect(statusLabel(TAP_STATUS.InsufficientBalance)).toBe("Low balance");
    expect(statusLabel(TAP_STATUS.CapReached)).toBe("Daily cap reached");
    expect(terminalTapNote(TAP_STATUS.CapReached)).toMatch(/will not charge again/);
    expect(terminalTapNote(TAP_STATUS.InsufficientBalance)).toMatch(/will not charge again/);
    expect(terminalTapNote(TAP_STATUS.Ok)).toBeNull();
  });

  it("reads status codes from numbers and names", () => {
    expect(statusCode(1)).toBe(TAP_STATUS.Duplicate);
    expect(statusCode("Blocked")).toBe(TAP_STATUS.Blocked);
    expect(statusCode({ tag: "CapReached" })).toBe(TAP_STATUS.CapReached);
  });
});
