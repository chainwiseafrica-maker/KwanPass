import { randomBytes } from "node:crypto";
import type { Paystack } from "./paystack.js";
import type { PlatformClient } from "./platform.js";
import { PermanentPaymentError, horizonResultCodes, paymentFailureMessage, SubmitRejected, type Payer } from "./stellar.js";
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
  if (row.state === "sending" && deps.store.reclaimStale(reference, STALE_SENDING_MS)) {
    deps.log("sending_reclaimed", { reference });
  } else if (row.state === "completed" || row.state === "failed" || row.state === "sending") {
    return row;
  }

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
        message: `GHS ${row.amount} received by ${data.channel}`,
        external_transaction_id: reference,
        funds_received_at: new Date().toISOString(),
      });
      deps.log("offchain_received", { reference, transaction_id: row.transaction_id, amount: row.amount });
    }
  }

  // paid -> sending -> completed (only one caller wins "sending")
  if (!deps.store.transition(reference, ["paid"], "sending")) return deps.store.get(reference);
  try {
    const hash = await payOnce(deps, reference);
    deps.store.transition(reference, ["sending"], "completed", { stellar_tx: hash });
    const tx = await deps.platform.getTransaction(row.transaction_id);
    await deps.platform.rpc("notify_onchain_funds_sent", { transaction_id: row.transaction_id, stellar_transaction_id: hash, message: "KGHS sent" });
    deps.log("onchain_sent", { reference, transaction_id: row.transaction_id, hash, destination: tx.destination_account, memo: tx.memo });
  } catch (e) {
    if (e instanceof PermanentPaymentError) {
      deps.store.clearPayment(reference);
      if (deps.store.transition(reference, ["sending"], "failed", { detail: e.message })) {
        await deps.platform.rpc("notify_transaction_error", { transaction_id: row.transaction_id, message: e.message }).catch(() => undefined);
      }
      deps.log("onchain_send_permanent", { reference, transaction: e.codes.transaction, operations: e.codes.operations });
      return deps.store.get(reference);
    }
    const message = e instanceof Error ? e.message : String(e);
    // Back to "paid" with the envelope still saved: a later poll/webhook resumes the SAME payment.
    deps.store.transition(reference, ["sending"], "paid", { detail: `send failed: ${message.slice(0, 200)}` });
    deps.log("onchain_send_error", { reference, message });
  }
  return deps.store.get(reference);
}

export const STALE_SENDING_MS = 60_000;
/** Ledger close lag allowed after an envelope's maxTime before we call it dead. */
export const EXPIRY_GRACE_SECONDS = 15;

/**
 * Pays the customer exactly once. The signed envelope (fixed sequence + time
 * bounds) is persisted before submission. After a timeout or crash we first
 * look the hash up on the ledger, then resubmit the IDENTICAL envelope (same
 * sequence number: the network can apply it at most once). A new envelope is
 * built only once the old one has expired un-applied.
 */
async function payOnce(deps: DepositDeps, reference: string): Promise<string> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const row = deps.store.get(reference)!;
    if (row.pay_hash && row.pay_xdr && row.pay_max_time) {
      const seen = await deps.payer.lookup(row.pay_hash);
      if (seen === "success") return row.pay_hash;
      if (seen === "failed") {
        const codes = (await deps.payer.failureCodes?.(row.pay_hash)) ?? null;
        const human = paymentFailureMessage(codes, reference);
        // op_underfunded (and the other permanent codes) consumed a fee and will fail again.
        if (human && codes) throw new PermanentPaymentError(human, codes);
        deps.store.clearPayment(reference); // it consumed its sequence number and paid nothing
        continue;
      }
      if (Date.now() / 1000 <= row.pay_max_time + EXPIRY_GRACE_SECONDS) {
        const outcome = await submitEnvelope(deps, reference, row.pay_hash, row.pay_xdr);
        if (outcome === "success") return row.pay_hash;
        if (outcome === "rebuild") continue;
        throw new Error("payment submitted, waiting for the ledger");
      }
      // Expired and not on the ledger: it can never apply, so a new envelope cannot double-pay.
      deps.store.clearPayment(reference);
      deps.log("payment_envelope_expired", { reference, hash: row.pay_hash });
      continue;
    }
    const tx = await deps.platform.getTransaction(row.transaction_id);
    if (!tx.destination_account) throw new Error("transaction has no destination account");
    const prepared = await deps.payer.prepare({
      destination: tx.destination_account,
      // The Paystack-verified amount on the row. amount_out on the platform can change
      // while a failed envelope is being rebuilt; that must not change what was paid for.
      amount: row.amount,
      memo: tx.memo,
      memoType: tx.memo_type,
    });
    deps.store.savePayment(reference, prepared); // persisted BEFORE the first submit
    deps.log("payment_prepared", { reference, hash: prepared.hash, max_time: prepared.maxTime });
    const outcome = await submitEnvelope(deps, reference, prepared.hash, prepared.xdr);
    if (outcome === "success") return prepared.hash;
    if (outcome === "rebuild") continue;
    throw new Error("payment submitted, waiting for the ledger");
  }
  throw new Error("payment could not be completed");
}

/**
 * Submit one frozen envelope. `tx_bad_seq` and `tx_too_late` are surfaced, then
 * rebuilt only when lookup says that hash did not apply. A success lookup
 * returns the original hash and does not pay again.
 */
async function submitEnvelope(deps: DepositDeps, reference: string, hash: string, xdr: string): Promise<"success" | "rebuild" | "pending"> {
  try {
    await deps.payer.submit(xdr);
  } catch (e) {
    if (e instanceof SubmitRejected) {
      const seen = await deps.payer.lookup(hash);
      if (seen === "success") return "success";
      deps.store.clearPayment(reference);
      deps.log("payment_envelope_rejected", { reference, hash, code: e.code, lookup: seen });
      return "rebuild";
    }
    const codes = horizonResultCodes(e);
    deps.log("payment_submit_unknown", {
      reference,
      hash,
      message: e instanceof Error ? e.message : String(e),
      result_transaction: codes?.transaction ?? null,
      result_operations: codes?.operations ?? [],
    });
    const human = paymentFailureMessage(codes, reference);
    if (human && codes) throw new PermanentPaymentError(human, codes);
    throw e;
  }
  const after = await deps.payer.lookup(hash);
  if (after === "success") return "success";
  if (after === "failed") {
    const codes = (await deps.payer.failureCodes?.(hash)) ?? null;
    const human = paymentFailureMessage(codes, reference);
    if (human && codes) throw new PermanentPaymentError(human, codes);
    deps.store.clearPayment(reference);
    return "rebuild";
  }
  return "pending";
}
