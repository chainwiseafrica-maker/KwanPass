import { randomBytes } from "node:crypto";
import type { Paystack } from "./paystack.js";
import type { PlatformClient } from "./platform.js";
import type { Payer } from "./stellar.js";
import type { DepositRow, DepositStore } from "./store.js";

export interface DepositDeps {
  store: DepositStore;
  platform: PlatformClient;
  paystack: Paystack;
  payer: Payer;
  assetId: string; // stellar:KGHS:G...
  log: (event: string, data: Record<string, unknown>) => void;
}

export function newReference(transactionId: string): string {
  return `kpa_${transactionId.replace(/-/g, "").slice(0, 12)}_${randomBytes(6).toString("hex")}`;
}

export function toPesewas(amount: string): number {
  const [w, f = ""] = amount.split(".");
  return Number(w) * 100 + Number((f + "00").slice(0, 2));
}

/**
 * Called from the status poll, the card return URL and the Paystack webhook.
 * Idempotent: Paystack is the source of truth (server-side verify), and each
 * state change is an atomic compare-and-set, so concurrent callers can never
 * send KGHS twice.
 */
export async function settle(deps: DepositDeps, reference: string): Promise<DepositRow | null> {
  const row = deps.store.get(reference);
  if (!row) return null;
  if (row.state === "completed" || row.state === "failed" || row.state === "sending") return row;

  if (row.state === "awaiting_payment") {
    const v = await deps.paystack.verify(reference);
    const data = v.data;
    if (!data || data.status !== "success") {
      if (data && ["failed", "abandoned", "reversed"].includes(data.status)) {
        if (deps.store.transition(reference, ["awaiting_payment"], "failed", { detail: `paystack ${data.status}: ${data.gateway_response}` })) {
          await deps.platform.rpc("notify_transaction_error", { transaction_id: row.transaction_id, message: `Payment ${data.status}` }).catch(() => undefined);
        }
      }
      return deps.store.get(reference);
    }
    if (data.currency !== "GHS" || data.amount !== toPesewas(row.amount)) {
      deps.store.transition(reference, ["awaiting_payment"], "failed", { detail: `amount mismatch ${data.amount} ${data.currency}` });
      await deps.platform.rpc("notify_transaction_error", { transaction_id: row.transaction_id, message: "Paid amount does not match" }).catch(() => undefined);
      return deps.store.get(reference);
    }
    if (deps.store.transition(reference, ["awaiting_payment"], "paid", { detail: `paystack ${data.channel} id ${data.id}` })) {
      await deps.platform.rpc("notify_offchain_funds_received", {
        transaction_id: row.transaction_id,
        message: `GH₵${row.amount} received by ${data.channel}`,
        external_transaction_id: reference,
        funds_received_at: new Date().toISOString(),
      });
      deps.log("offchain_received", { reference, transaction_id: row.transaction_id, amount: row.amount });
    }
  }

  // paid -> sending -> completed (only one caller wins "sending")
  if (!deps.store.transition(reference, ["paid"], "sending")) return deps.store.get(reference);
  try {
    const tx = await deps.platform.getTransaction(row.transaction_id);
    if (!tx.destination_account) throw new Error("transaction has no destination account");
    const amountOut = tx.amount_out?.amount ?? row.amount;
    const hash = await deps.payer.pay({ destination: tx.destination_account, amount: amountOut, memo: tx.memo, memoType: tx.memo_type });
    deps.store.transition(reference, ["sending"], "completed", { stellar_tx: hash });
    await deps.platform.rpc("notify_onchain_funds_sent", { transaction_id: row.transaction_id, stellar_transaction_id: hash, message: "KGHS sent" });
    deps.log("onchain_sent", { reference, transaction_id: row.transaction_id, hash, destination: tx.destination_account, memo: tx.memo });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    // Back to "paid" so a later poll/webhook retries the payment.
    deps.store.transition(reference, ["sending"], "paid", { detail: `send failed: ${message.slice(0, 200)}` });
    deps.log("onchain_send_error", { reference, message });
  }
  return deps.store.get(reference);
}
