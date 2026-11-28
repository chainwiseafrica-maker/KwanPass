import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

export type DepositState = "awaiting_payment" | "paid" | "sending" | "completed" | "failed";

export interface DepositRow {
  reference: string;
  transaction_id: string;
  amount: string; // GHS, 2dp
  method: "momo" | "card";
  state: DepositState;
  stellar_tx: string | null;
  detail: string | null;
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
  }

  insert(row: Omit<DepositRow, "created_at" | "updated_at" | "stellar_tx" | "detail" | "state">): void {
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
}
