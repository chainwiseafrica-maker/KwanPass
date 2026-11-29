import type { OfflineSnapshot, OutboxRecord } from "@kwanpass/clients";

const DB_NAME = "kwanpass-validator";

interface StoredSnapshot {
  fetchedAt: string;
  ledgerTime: string;
  maxBatch: number;
  rules: {
    dailyCap: string;
    busFare: string;
    trainFare: string;
    discountBps: number;
    windowSecs: string;
  };
  cards: Record<string, { balance: string; spent: string; blocked: boolean; lastBus: string }>;
}

interface StoredOutbox {
  clientSeq: string;
  card: string;
  mode: number;
  km: number;
  state: "pending" | "synced";
  status?: number;
  charged?: string;
  discounted?: boolean;
  txHash?: string;
}

interface StoredBatchRow {
  card: string;
  mode: number;
  km: number;
  clientSeq: string;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("kv")) db.createObjectStore("kv");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB did not open."));
  });
}

async function readKey<T>(key: string): Promise<T | null> {
  const db = await openDb();
  try {
    const value = await new Promise<T | undefined>((resolve, reject) => {
      const request = db.transaction("kv", "readonly").objectStore("kv").get(key);
      request.onsuccess = () => resolve(request.result as T | undefined);
      request.onerror = () => reject(request.error);
    });
    return value ?? null;
  } finally {
    db.close();
  }
}

async function writeKey(key: string, value: unknown): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const request = db.transaction("kv", "readwrite").objectStore("kv").put(value, key);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

function toStoredSnapshot(snapshot: OfflineSnapshot): StoredSnapshot {
  const cards: StoredSnapshot["cards"] = {};
  for (const [id, card] of Object.entries(snapshot.cards)) {
    cards[id] = {
      balance: card.balance.toString(),
      spent: card.spent.toString(),
      blocked: card.blocked,
      lastBus: card.lastBus.toString(),
    };
  }
  return {
    fetchedAt: snapshot.fetchedAt,
    ledgerTime: snapshot.ledgerTime.toString(),
    maxBatch: snapshot.maxBatch,
    rules: {
      dailyCap: snapshot.rules.dailyCap.toString(),
      busFare: snapshot.rules.busFare.toString(),
      trainFare: snapshot.rules.trainFare.toString(),
      discountBps: snapshot.rules.discountBps,
      windowSecs: snapshot.rules.windowSecs.toString(),
    },
    cards,
  };
}

function fromStoredSnapshot(stored: StoredSnapshot): OfflineSnapshot {
  const cards: OfflineSnapshot["cards"] = {};
  for (const [id, card] of Object.entries(stored.cards)) {
    cards[id] = {
      balance: BigInt(card.balance),
      spent: BigInt(card.spent),
      blocked: card.blocked,
      lastBus: BigInt(card.lastBus),
    };
  }
  return {
    fetchedAt: stored.fetchedAt,
    ledgerTime: BigInt(stored.ledgerTime),
    maxBatch: stored.maxBatch,
    rules: {
      dailyCap: BigInt(stored.rules.dailyCap),
      busFare: BigInt(stored.rules.busFare),
      trainFare: BigInt(stored.rules.trainFare),
      discountBps: stored.rules.discountBps,
      windowSecs: BigInt(stored.rules.windowSecs),
    },
    cards,
  };
}

function toStoredOutbox(item: OutboxRecord): StoredOutbox {
  return {
    clientSeq: item.clientSeq.toString(),
    card: item.card.toString(),
    mode: item.mode,
    km: item.km,
    state: item.state,
    status: item.status,
    charged: item.charged?.toString(),
    discounted: item.discounted,
    txHash: item.txHash,
  };
}

function fromStoredOutbox(item: StoredOutbox): OutboxRecord {
  return {
    clientSeq: BigInt(item.clientSeq),
    card: BigInt(item.card),
    mode: item.mode,
    km: item.km,
    state: item.state,
    status: item.status,
    charged: item.charged === undefined ? undefined : BigInt(item.charged),
    discounted: item.discounted,
    txHash: item.txHash,
  };
}

export async function loadLastSeq(validator: string): Promise<bigint | null> {
  const stored = await readKey<string>(`seq:${validator}`);
  return stored === null ? null : BigInt(stored);
}

export async function saveLastSeq(validator: string, seq: bigint): Promise<void> {
  await writeKey(`seq:${validator}`, seq.toString());
}

/** In-flight wallet tap_seq, so a retry after a lost response reuses it. */
export async function loadInflightSeq(validator: string): Promise<{ seq: bigint; card: bigint } | null> {
  const stored = await readKey<string>(`inflight:${validator}`);
  if (!stored) return null;
  const [seq, card] = stored.split(":");
  if (!seq || !card) return null;
  return { seq: BigInt(seq), card: BigInt(card) };
}

export async function saveInflightSeq(validator: string, inflight: { seq: bigint; card: bigint } | null): Promise<void> {
  await writeKey(`inflight:${validator}`, inflight ? `${inflight.seq.toString()}:${inflight.card.toString()}` : "");
}

export async function loadSnapshot(): Promise<OfflineSnapshot | null> {
  const stored = await readKey<StoredSnapshot>("snapshot");
  return stored ? fromStoredSnapshot(stored) : null;
}

export async function saveSnapshot(snapshot: OfflineSnapshot): Promise<void> {
  await writeKey("snapshot", toStoredSnapshot(snapshot));
}

export async function loadOutbox(): Promise<OutboxRecord[]> {
  const stored = await readKey<StoredOutbox[]>("outbox");
  return stored ? stored.map(fromStoredOutbox) : [];
}

export async function saveOutbox(items: OutboxRecord[]): Promise<void> {
  await writeKey("outbox", items.map(toStoredOutbox));
}

export async function clearOutbox(): Promise<void> {
  await writeKey("outbox", []);
  await writeKey("last-batch", []);
}

export interface ReplayRow {
  card: bigint;
  mode: number;
  km: number;
  clientSeq: bigint;
}

export async function loadLastBatch(): Promise<ReplayRow[]> {
  const stored = await readKey<StoredBatchRow[]>("last-batch");
  if (!stored) return [];
  return stored.map((row) => ({
    card: BigInt(row.card),
    mode: row.mode,
    km: row.km,
    clientSeq: BigInt(row.clientSeq),
  }));
}

export async function saveLastBatch(rows: ReplayRow[]): Promise<void> {
  const stored: StoredBatchRow[] = rows.map((row) => ({
    card: row.card.toString(),
    mode: row.mode,
    km: row.km,
    clientSeq: row.clientSeq.toString(),
  }));
  await writeKey("last-batch", stored);
}
