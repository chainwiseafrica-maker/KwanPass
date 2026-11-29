import { MODE_BUS, MODE_TRAIN, quoteTrainFare } from "./fare.js";

/** Matches `FareEngine::MAX_BATCH`. A longer vector is rejected on chain. */
export const MAX_BATCH = 40;

export const TAP_STATUS = {
  Ok: 0,
  Duplicate: 1,
  Blocked: 2,
  InsufficientBalance: 3,
  CapReached: 4,
  BadMode: 5,
} as const;

export interface FareRules {
  dailyCap: bigint;
  busFare: bigint;
  trainFare: bigint;
  discountBps: number;
  windowSecs: bigint;
}

export interface CardView {
  balance: bigint;
  spent: bigint;
  blocked: boolean;
  /** Ledger timestamp of the latest bus tap. Zero means there is none. */
  lastBus: bigint;
}

export interface OfflineSnapshot {
  fetchedAt: string;
  /** Seconds from `getLatestLedger`, not the phone clock. */
  ledgerTime: bigint;
  maxBatch: number;
  rules: FareRules;
  cards: Record<string, CardView>;
}

export interface OfflineOutcome {
  ok: boolean;
  queued: boolean;
  status: number;
  charged: bigint;
  discounted: boolean;
  snapshot: OfflineSnapshot;
}

export interface BatchItemResult {
  clientSeq: bigint;
  status: number;
  charged: bigint;
  discounted: boolean;
}

export interface OutboxRecord {
  clientSeq: bigint;
  card: bigint;
  mode: number;
  km: number;
  state: "pending" | "synced";
  status?: number;
  charged?: bigint;
  discounted?: boolean;
  txHash?: string;
}

const STATUS_NAMES: Record<string, number> = {
  Ok: TAP_STATUS.Ok,
  Duplicate: TAP_STATUS.Duplicate,
  Blocked: TAP_STATUS.Blocked,
  InsufficientBalance: TAP_STATUS.InsufficientBalance,
  CapReached: TAP_STATUS.CapReached,
  BadMode: TAP_STATUS.BadMode,
};

/** Accept the numeric code, the name, or a tagged enum from the generated client. */
export function statusCode(status: unknown): number {
  if (typeof status === "number" && Number.isInteger(status)) return status;
  if (typeof status === "bigint") return Number(status);
  if (typeof status === "string") {
    if (status in STATUS_NAMES) return STATUS_NAMES[status];
    if (/^\d+$/.test(status)) return Number(status);
    return -1;
  }
  if (status && typeof status === "object" && "tag" in status) {
    return statusCode((status as { tag: unknown }).tag);
  }
  return -1;
}

/** A failed row keeps its sequence, so the phone must queue a new one. */
export function terminalTapNote(code: number): string | null {
  if (code === TAP_STATUS.InsufficientBalance || code === TAP_STATUS.CapReached) {
    return "This sequence will not charge again. Queue the tap again.";
  }
  return null;
}

export function statusLabel(code: number): string {
  switch (code) {
    case TAP_STATUS.Ok:
      return "Charged";
    case TAP_STATUS.Duplicate:
      return "Duplicate tap";
    case TAP_STATUS.Blocked:
      return "Card blocked";
    case TAP_STATUS.InsufficientBalance:
      return "Low balance";
    case TAP_STATUS.CapReached:
      return "Daily cap reached";
    case TAP_STATUS.BadMode:
      return "Unknown mode";
    default:
      return "Card is not in the snapshot";
  }
}

/** First seq is 1. Each later seq is one greater than the last one handed out. */
export function nextClientSeq(last: bigint | null): bigint {
  if (last === null) return 1n;
  if (last < 0n) throw new Error("client_seq cannot be negative.");
  const next = last + 1n;
  if (next <= last) throw new Error("client_seq overflow.");
  return next;
}

/** Persisted wallet tap sequence. `inflight` is reused until the attempt settles. */
export interface WalletSeqState {
  last: bigint;
  inflight: { seq: bigint; card: bigint } | null;
}

/**
 * Sequence for a wallet `tap_seq`. A retry for the same card reuses `inflight`,
 * so a lost response cannot charge twice. A new card allocates the next seq.
 */
export function beginWalletTap(state: WalletSeqState | null, card: bigint): { state: WalletSeqState; seq: bigint } {
  if (state?.inflight && state.inflight.card === card) return { state, seq: state.inflight.seq };
  const seq = nextClientSeq(state?.last ?? null);
  return { state: { last: seq, inflight: { seq, card } }, seq };
}

/** Clear the in-flight seq after the ledger has answered, including Duplicate. */
export function finishWalletTap(state: WalletSeqState, seq: bigint): WalletSeqState {
  if (state.inflight?.seq === seq) return { ...state, inflight: null };
  return state;
}

export function chunkPending<T>(items: T[], maxBatch: number): T[][] {
  if (!Number.isInteger(maxBatch) || maxBatch < 1) {
    throw new Error("Batch size must be a positive whole number.");
  }
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += maxBatch) {
    chunks.push(items.slice(index, index + maxBatch));
  }
  return chunks;
}

function cloneSnapshot(snapshot: OfflineSnapshot): OfflineSnapshot {
  const cards: Record<string, CardView> = {};
  for (const [id, card] of Object.entries(snapshot.cards)) {
    cards[id] = { ...card };
  }
  return { ...snapshot, rules: { ...snapshot.rules }, cards };
}

function inWindow(rules: FareRules, ledgerTime: bigint, lastBus: bigint): boolean {
  if (lastBus <= 0n || ledgerTime < lastBus) return false;
  return ledgerTime - lastBus <= rules.windowSecs;
}

/**
 * Check one tap against the cached snapshot. Uses the snapshot's ledger time,
 * then deducts a successful fare so a later tap on the same card cannot overspend.
 */
export function decideOfflineTap(
  snapshot: OfflineSnapshot,
  card: bigint,
  mode: number,
  km: number,
): OfflineOutcome {
  if (!Number.isInteger(km) || km < 0) {
    throw new Error("Enter kilometres as a whole number.");
  }
  const current = snapshot.cards[card.toString()];
  if (!current) {
    return { ok: false, queued: false, status: -1, charged: 0n, discounted: false, snapshot };
  }
  if (current.blocked) {
    return { ok: false, queued: false, status: TAP_STATUS.Blocked, charged: 0n, discounted: false, snapshot };
  }
  const { rules, ledgerTime } = snapshot;
  let fare = 0n;
  let discounted = false;
  if (mode === MODE_BUS) {
    fare = rules.busFare;
  } else if (mode === MODE_TRAIN) {
    discounted = inWindow(rules, ledgerTime, current.lastBus);
    fare = quoteTrainFare(rules.trainFare, rules.discountBps, discounted);
  } else {
    return { ok: false, queued: false, status: TAP_STATUS.BadMode, charged: 0n, discounted: false, snapshot };
  }
  if (fare <= 0n) {
    return { ok: false, queued: false, status: TAP_STATUS.CapReached, charged: 0n, discounted: false, snapshot };
  }
  if (current.spent >= rules.dailyCap) {
    return { ok: true, queued: true, status: TAP_STATUS.Ok, charged: 0n, discounted, snapshot };
  }
  const room = rules.dailyCap - current.spent;
  const charged = fare < room ? fare : room;
  if (charged <= 0n) {
    return { ok: true, queued: true, status: TAP_STATUS.Ok, charged: 0n, discounted, snapshot };
  }
  if (current.balance < charged) {
    return {
      ok: false,
      queued: false,
      status: TAP_STATUS.InsufficientBalance,
      charged: 0n,
      discounted: false,
      snapshot,
    };
  }
  const next = cloneSnapshot(snapshot);
  const view = next.cards[card.toString()];
  view.balance -= charged;
  view.spent += charged;
  if (mode === MODE_BUS) view.lastBus = ledgerTime;
  return { ok: true, queued: true, status: TAP_STATUS.Ok, charged, discounted, snapshot: next };
}

/**
 * Mark the rows a batch answered. Rows already synced stay as they are.
 * A Duplicate result does not replace a fare that was already recorded.
 */
export function applyBatchResults(
  items: OutboxRecord[],
  results: BatchItemResult[],
  txHash: string,
): OutboxRecord[] {
  const bySeq = new Map(results.map((result) => [result.clientSeq.toString(), result]));
  return items.map((item) => {
    if (item.state === "synced") return item;
    const result = bySeq.get(item.clientSeq.toString());
    if (!result) return item;
    const duplicate = result.status === TAP_STATUS.Duplicate;
    return {
      ...item,
      state: "synced",
      status: result.status,
      charged: duplicate ? (item.charged ?? 0n) : result.charged,
      discounted: duplicate ? Boolean(item.discounted) : result.discounted,
      txHash: duplicate ? (item.txHash ?? txHash) : txHash,
    };
  });
}
