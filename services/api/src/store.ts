import { DatabaseSync } from "node:sqlite";

export type PaymentMethod = "momo" | "card";
export type PaymentStatus = "pending" | "processing" | "credited" | "failed";
export type CashoutRole = "driver" | "operator";

export interface PaymentRow {
  payment_ref: string;
  card: string;
  amount: string;
  method: PaymentMethod;
  status: PaymentStatus;
  tx_hash: string | null;
  created_at: number;
  updated_at: number;
  detail: string | null;
}

export interface PayoutRow {
  payout_ref: string;
  role: CashoutRole;
  recipient: string;
  phone: string;
  amount: string;
  tx_hash: string;
  created_at: number;
}

function asPayment(value: unknown): PaymentRow | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const method = row.method === "card" ? "card" : "momo";
  const status = String(row.status) as PaymentStatus;
  return {
    payment_ref: String(row.payment_ref),
    card: String(row.card),
    amount: String(row.amount),
    method,
    status,
    tx_hash: row.tx_hash == null ? null : String(row.tx_hash),
    created_at: Number(row.created_at),
    updated_at: Number(row.updated_at),
    detail: row.detail == null ? null : String(row.detail),
  };
}

export class PaymentStore {
  constructor(private readonly db: DatabaseSync) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS payments (
        payment_ref TEXT PRIMARY KEY,
        card TEXT NOT NULL,
        amount TEXT NOT NULL,
        method TEXT NOT NULL,
        status TEXT NOT NULL,
        tx_hash TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        detail TEXT
      );
      CREATE TABLE IF NOT EXISTS payouts (
        payout_ref TEXT PRIMARY KEY,
        role TEXT NOT NULL,
        recipient TEXT NOT NULL,
        phone TEXT NOT NULL,
        amount TEXT NOT NULL,
        tx_hash TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS idempotency (
        key TEXT PRIMARY KEY,
        scope TEXT NOT NULL,
        request_hash TEXT NOT NULL,
        status TEXT NOT NULL,
        http_status INTEGER,
        body TEXT,
        created_at INTEGER NOT NULL
      );
    `);
  }

  static open(path: string): PaymentStore {
    return new PaymentStore(new DatabaseSync(path));
  }

  close(): void {
    this.db.close();
  }

  insertPayment(row: PaymentRow): void {
    this.db
      .prepare(
        `INSERT INTO payments
          (payment_ref, card, amount, method, status, tx_hash, created_at, updated_at, detail)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        row.payment_ref,
        row.card,
        row.amount,
        row.method,
        row.status,
        row.tx_hash,
        row.created_at,
        row.updated_at,
        row.detail,
      );
  }

  getPayment(ref: string): PaymentRow | null {
    return asPayment(this.db.prepare(`SELECT * FROM payments WHERE payment_ref = ?`).get(ref));
  }

  /** Pending and credited top-ups since `sinceMs`, optionally for one card. Failed rows are ignored. */
  openTopUpStroops(sinceMs: number, card?: string): bigint {
    const rows = card
      ? this.db
          .prepare(`SELECT amount FROM payments WHERE created_at >= ? AND card = ? AND status != 'failed'`)
          .all(sinceMs, card)
      : this.db.prepare(`SELECT amount FROM payments WHERE created_at >= ? AND status != 'failed'`).all(sinceMs);
    let total = 0n;
    if (!Array.isArray(rows)) return total;
    for (const row of rows) {
      if (row && typeof row === "object" && "amount" in row) {
        total += BigInt(String((row as { amount: unknown }).amount));
      }
    }
    return total;
  }

  /** Move pending -> processing. One caller wins. */
  claim(ref: string, now: number): "claimed" | "missing" | "credited" | "failed" | "processing" {
    const existing = this.getPayment(ref);
    if (!existing) return "missing";
    if (existing.status === "credited") return "credited";
    if (existing.status === "failed") return "failed";
    if (existing.status === "processing") return "processing";
    const result = this.db
      .prepare(
        `UPDATE payments SET status = 'processing', updated_at = ?
         WHERE payment_ref = ? AND status = 'pending'`,
      )
      .run(now, ref);
    return Number(result.changes) === 1 ? "claimed" : "processing";
  }

  markCredited(ref: string, txHash: string, now: number): void {
    this.db
      .prepare(
        `UPDATE payments SET status = 'credited', tx_hash = ?, updated_at = ?, detail = NULL
         WHERE payment_ref = ?`,
      )
      .run(txHash, now, ref);
  }

  markFailed(ref: string, detail: string, now: number): void {
    this.markFailedIfPending(ref, detail, now);
  }

  /** Decline only a payment that has not started an on-chain credit. */
  markFailedIfPending(ref: string, detail: string, now: number): boolean {
    const result = this.db
      .prepare(
        `UPDATE payments SET status = 'failed', detail = ?, updated_at = ?
         WHERE payment_ref = ? AND status = 'pending'`,
      )
      .run(detail, now, ref);
    return Number(result.changes) === 1;
  }

  markPending(ref: string, now: number): void {
    this.db
      .prepare(
        `UPDATE payments SET status = 'pending', updated_at = ?
         WHERE payment_ref = ? AND status = 'processing'`,
      )
      .run(now, ref);
  }

  beginIdempotency(
    key: string,
    scope: string,
    requestHash: string,
    now: number,
  ):
    | { kind: "new" }
    | { kind: "busy" }
    | { kind: "conflict" }
    | { kind: "done"; status: number; body: string } {
    try {
      this.db
        .prepare(
          `INSERT INTO idempotency (key, scope, request_hash, status, created_at)
           VALUES (?, ?, ?, 'processing', ?)`,
        )
        .run(key, scope, requestHash, now);
      return { kind: "new" };
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (!/UNIQUE/i.test(message)) throw error;
    }
    const row = this.db
      .prepare(`SELECT request_hash, status, http_status, body FROM idempotency WHERE key = ?`)
      .get(key) as { request_hash?: string; status?: string; http_status?: number | null; body?: string | null } | undefined;
    if (!row) return { kind: "busy" };
    if (row.request_hash !== requestHash) return { kind: "conflict" };
    if (row.status === "done" && typeof row.http_status === "number" && typeof row.body === "string") {
      return { kind: "done", status: row.http_status, body: row.body };
    }
    return { kind: "busy" };
  }

  finishIdempotency(key: string, status: number, body: string): void {
    this.db
      .prepare(`UPDATE idempotency SET status = 'done', http_status = ?, body = ? WHERE key = ? AND status = 'processing'`)
      .run(status, body, key);
  }

  dropIdempotency(key: string): void {
    this.db.prepare(`DELETE FROM idempotency WHERE key = ? AND status = 'processing'`).run(key);
  }

  insertPayout(row: PayoutRow): void {
    this.db
      .prepare(
        `INSERT INTO payouts (payout_ref, role, recipient, phone, amount, tx_hash, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(row.payout_ref, row.role, row.recipient, row.phone, row.amount, row.tx_hash, row.created_at);
  }
}
