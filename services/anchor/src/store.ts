import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

export type DepositState = "awaiting_payment" | "paid" | "sending" | "completed" | "failed";

export interface DepositRow {
  reference: string;
  transaction_id: string;
  amount: string; // GHS, 2dp
  method: "momo" | "card" | "test_card";
  state: DepositState;
  stellar_tx: string | null;
  detail: string | null;
  /** Frozen signed payment envelope, persisted before it is ever submitted. */
  pay_hash: string | null;
  pay_xdr: string | null;
  pay_max_time: number | null;
  created_at: number;
  updated_at: number;
}

export class DepositStore {
  private db: DatabaseSync;
  constructor(file: string) {
    if (file !== ":memory:") mkdirSync(path.dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    this.db.exec(`CREATE TABLE IF NOT EXISTS deposits (
      reference TEXT PRIMARY KEY,
      transaction_id TEXT NOT NULL,
      amount TEXT NOT NULL,
      method TEXT NOT NULL,
      state TEXT NOT NULL,
      stellar_tx TEXT,
      detail TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS deposits_tx ON deposits(transaction_id);`);
    this.db.exec(`CREATE TABLE IF NOT EXISTS chain_payments (
      reference TEXT PRIMARY KEY,
      hash TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );`);
    for (const col of ["pay_hash TEXT", "pay_xdr TEXT", "pay_max_time INTEGER"]) {
      try {
        this.db.exec(`ALTER TABLE deposits ADD COLUMN ${col}`);
      } catch {
        // column already exists
      }
    }
  }

  insert(row: Pick<DepositRow, "reference" | "transaction_id" | "amount" | "method">): void {
    const now = Date.now();
    this.db
      .prepare("INSERT INTO deposits (reference, transaction_id, amount, method, state, created_at, updated_at) VALUES (?, ?, ?, ?, 'awaiting_payment', ?, ?)")
      .run(row.reference, row.transaction_id, row.amount, row.method, now, now);
  }

  get(reference: string): DepositRow | null {
    return (this.db.prepare("SELECT * FROM deposits WHERE reference = ?").get(reference) as DepositRow | undefined) ?? null;
  }

  byTransaction(id: string): DepositRow | null {
    return (this.db.prepare("SELECT * FROM deposits WHERE transaction_id = ? ORDER BY created_at DESC LIMIT 1").get(id) as DepositRow | undefined) ?? null;
  }

  /** Atomic state transition. Returns true only for the caller that won the race. */
  transition(reference: string, from: DepositState[], to: DepositState, patch: { stellar_tx?: string; detail?: string } = {}): boolean {
    const marks = from.map(() => "?").join(",");
    const res = this.db
      .prepare(`UPDATE deposits SET state = ?, stellar_tx = COALESCE(?, stellar_tx), detail = COALESCE(?, detail), updated_at = ? WHERE reference = ? AND state IN (${marks})`)
      .run(to, patch.stellar_tx ?? null, patch.detail ?? null, Date.now(), reference, ...from);
    return Number(res.changes) === 1;
  }

  savePayment(reference: string, p: { hash: string; xdr: string; maxTime: number }): void {
    this.db.prepare("UPDATE deposits SET pay_hash = ?, pay_xdr = ?, pay_max_time = ?, updated_at = ? WHERE reference = ?").run(p.hash, p.xdr, p.maxTime, Date.now(), reference);
  }

  /** A mint or burn that already landed. A repeat of the reference must not pay again. */
  rememberChainPayment(reference: string, hash: string): void {
    this.db.prepare("INSERT INTO chain_payments (reference, hash, created_at) VALUES (?, ?, ?) ON CONFLICT(reference) DO NOTHING").run(reference, hash, Date.now());
  }

  chainPayment(reference: string): string | undefined {
    const row = this.db.prepare("SELECT hash FROM chain_payments WHERE reference = ?").get(reference) as { hash: string } | undefined;
    return row?.hash;
  }

  clearPayment(reference: string): void {
    this.db.prepare("UPDATE deposits SET pay_hash = NULL, pay_xdr = NULL, pay_max_time = NULL, updated_at = ? WHERE reference = ?").run(Date.now(), reference);
  }

  /** A "sending" row whose worker died: hand it back to "paid" so it can be resumed from its persisted envelope. */
  reclaimStale(reference: string, olderThanMs: number): boolean {
    const res = this.db.prepare("UPDATE deposits SET state = 'paid', updated_at = ? WHERE reference = ? AND state = 'sending' AND updated_at < ?").run(Date.now(), reference, Date.now() - olderThanMs);
    return Number(res.changes) === 1;
  }
}
