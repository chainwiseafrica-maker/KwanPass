/**
 * Pool watcher: every KGHS payment into the custodial pool that carries an id
 * memo (the card number) is credited to that card with FareEngine.top_up_ref.
 * The payment ref is sha256 of the Stellar operation id, so the credit is
 * idempotent on-chain: restarts, replays and double-processing cannot credit
 * twice even if local state is lost.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import path from "node:path";
import { confirmTransaction, type ConfirmOptions } from "@kwanpass/clients";
import { nativeToScVal, xdr } from "@stellar/stellar-sdk";

export interface PoolPayment {
  id: string;
  card: bigint;
  amount: bigint;
  txHash: string;
  from: string;
}

export interface WatcherDeps {
  horizonUrl: string;
  pool: string;
  assetCode: string;
  assetIssuer: string;
  statePath: string;
  credit: (p: PoolPayment, ref: Buffer) => Promise<{ hash: string; credited: boolean }>;
  /** RPC getTransaction. The cursor moves only after this reports SUCCESS. */
  getTransaction: (hash: string) => Promise<{ status: string }>;
  confirm?: ConfirmOptions;
  log: (event: string, data: Record<string, unknown>) => void;
  fetchImpl?: typeof fetch;
}

export function paymentRef(operationId: string): Buffer {
  return createHash("sha256").update(`stellar-op:${operationId}`).digest();
}

export function toStroops(amount: string): bigint {
  const [whole, frac = ""] = amount.split(".");
  return BigInt(whole) * 10_000_000n + BigInt((frac + "0000000").slice(0, 7));
}

interface HorizonPayment {
  id: string;
  paging_token: string;
  type: string;
  to?: string;
  from?: string;
  asset_code?: string;
  asset_issuer?: string;
  amount?: string;
  transaction_hash: string;
  transaction_successful?: boolean;
  transaction?: { memo_type?: string; memo?: string };
}

export function parsePoolPayments(records: HorizonPayment[], deps: Pick<WatcherDeps, "pool" | "assetCode" | "assetIssuer">): PoolPayment[] {
  const out: PoolPayment[] = [];
  for (const r of records) {
    if (r.type !== "payment" || r.to !== deps.pool || r.transaction_successful === false) continue;
    if (r.asset_code !== deps.assetCode || r.asset_issuer !== deps.assetIssuer || !r.amount) continue;
    if (r.transaction?.memo_type !== "id" || !r.transaction.memo || !/^\d+$/.test(r.transaction.memo)) continue;
    out.push({ id: r.id, card: BigInt(r.transaction.memo), amount: toStroops(r.amount), txHash: r.transaction_hash, from: r.from ?? "" });
  }
  return out;
}

export interface CreditReceipt { card: string; amount: string; paymentHash: string; hash: string }

export class PoolWatcher {
  private receipts: Record<string, CreditReceipt> = {};
  private cursor: string;
  private timer: NodeJS.Timeout | null = null;
  readonly processed: PoolPayment[] = [];

  constructor(private deps: WatcherDeps) {
    mkdirSync(path.dirname(deps.statePath), { recursive: true });
    const saved = existsSync(deps.statePath) ? JSON.parse(readFileSync(deps.statePath, "utf8")) : null;
    this.cursor = saved?.cursor ?? "now";
    this.receipts = saved?.receipts ?? {};
  }

  receiptForPayment(hash: string): CreditReceipt | null {
    return Object.hasOwn(this.receipts, hash) ? this.receipts[hash] : null;
  }

  private save(): void {
    const temp = `${this.deps.statePath}.tmp`;
    writeFileSync(temp, JSON.stringify({cursor:this.cursor, receipts:this.receipts}));
    renameSync(temp, this.deps.statePath);
  }

  async tick(): Promise<number> {
    const f = this.deps.fetchImpl ?? fetch;
    if (this.cursor === "now") {
      // Pin the cursor to the newest existing payment so nothing that arrives
      // between polls is skipped ("now" is re-evaluated on every request).
      const head = await f(`${this.deps.horizonUrl}/accounts/${this.deps.pool}/payments?order=desc&limit=1`);
      if (!head.ok) throw new Error(`horizon ${head.status}`);
      const latest = ((await head.json()) as { _embedded: { records: { paging_token: string }[] } })._embedded.records[0];
      this.cursor = latest?.paging_token ?? "0";
      this.save();
    }
    const url = `${this.deps.horizonUrl}/accounts/${this.deps.pool}/payments?order=asc&limit=50&join=transactions&cursor=${encodeURIComponent(this.cursor)}`;
    const res = await f(url);
    if (!res.ok) throw new Error(`horizon ${res.status}`);
    const body = (await res.json()) as { _embedded: { records: HorizonPayment[] } };
    const records = body._embedded.records;
    let done = 0;
    for (const record of records) {
      const [payment] = parsePoolPayments([record], this.deps);
      if (payment) {
        const result = await this.deps.credit(payment, paymentRef(payment.id));
        // A relay hash is not a credit. Failed and timed-out submits leave the cursor where it is.
        await confirmTransaction({ getTransaction: this.deps.getTransaction }, result.hash, this.deps.confirm);
        this.receipts[payment.txHash] = {card:payment.card.toString(), amount:payment.amount.toString(), paymentHash:payment.txHash, hash:result.hash};
        // Keep recent receipts available across restarts without unbounded state.
        const keys = Object.keys(this.receipts);
        if (keys.length > 10_000) delete this.receipts[keys[0]];
        this.processed.push(payment);
        this.deps.log("pool_topup", { op: payment.id, card: payment.card.toString(), amount: payment.amount.toString(), payment_tx: payment.txHash, topup_tx: result.hash, credited: result.credited });
        done++;
      }
      this.cursor = record.paging_token;
      this.save();
    }
    return done;
  }

  start(intervalMs = 5000): void {
    const loop = async () => {
      try {
        await this.tick();
      } catch (e) {
        this.deps.log("pool_watcher_error", { message: e instanceof Error ? e.message : String(e) });
      }
      this.timer = setTimeout(loop, intervalMs);
    };
    void loop();
  }

  stop(): void {
    if (this.timer) clearTimeout(this.timer);
  }
}

export function topUpRefArgs(pool: string, p: PoolPayment, ref: Buffer): xdr.ScVal[] {
  return [
    nativeToScVal(pool, { type: "address" }),
    nativeToScVal(p.card, { type: "u64" }),
    nativeToScVal(p.amount, { type: "i128" }),
    nativeToScVal(ref, { type: "bytes" }),
  ];
}
