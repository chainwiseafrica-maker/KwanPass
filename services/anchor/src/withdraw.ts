import { createHash } from "node:crypto";
import { ghsToStroops, type Treasury } from "./cash.js";
import type { Paystack } from "./paystack.js";
import type { ApTransaction, PlatformClient } from "./platform.js";
import type { DepositStore, WithdrawRow } from "./store.js";

/** Anchor Platform 5.0.1 uses this kind. It does not send "withdraw". */
export function isWithdrawal(kind: string): boolean {
  return kind === "withdrawal";
}

/** Stable memo id for one SEP-24 transaction. A second submit of the form reuses it. */
export function withdrawMemo(transactionId: string): string {
  return createHash("sha256").update(`kwanpass-withdraw:${transactionId}`).digest().readBigUInt64BE(0).toString();
}

export interface IncomingPayment {
  paging_token: string;
  transaction_hash: string;
  from: string;
  to: string;
  amount: string;
  asset_code?: string;
  asset_issuer?: string;
  memo?: string;
  memo_type?: string;
  type?: string;
}

/** Retryable platform, Horizon, or Paystack failures become an error after this many passes. */
export const MAX_WITHDRAW_ATTEMPTS = 5;

export interface WithdrawWatchDeps {
  store: DepositStore;
  distributionAccount: string;
  assetCode: string;
  assetIssuer: string;
  payments: (cursor: string) => Promise<IncomingPayment[]>;
  platform: {
    getTransaction(id: string): Promise<ApTransaction>;
    rpc(method: string, params: Record<string, unknown>): Promise<unknown>;
  };
  treasury: Treasury;
  paystack: Paystack;
  log: (event: string, data: Record<string, unknown>) => void;
}

function sameAmount(paid: string, expected: string): boolean {
  try {
    return ghsToStroops(paid) === ghsToStroops(expected);
  } catch {
    return false;
  }
}

function mismatch(payment: IncomingPayment, row: WithdrawRow, deps: WithdrawWatchDeps): string | null {
  if (payment.from === deps.distributionAccount || payment.from === deps.assetIssuer) {
    return `Payment ${payment.transaction_hash} came from ${payment.from}, not the rider's wallet.`;
  }
  if (payment.asset_code !== deps.assetCode || payment.asset_issuer !== deps.assetIssuer) {
    return `Payment ${payment.transaction_hash} was ${payment.asset_code ?? "native"} from ${payment.asset_issuer ?? "unknown"}, not ${deps.assetCode}.`;
  }
  if (!sameAmount(payment.amount, row.amount)) {
    return `Payment ${payment.transaction_hash} was ${payment.amount} ${deps.assetCode}, not ${row.amount}.`;
  }
  return null;
}

function rpcMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Withdraw could not finish.";
}

/** Anchor Platform 5.0.1 rejects notify_onchain_funds_received once its observer has moved the tx. */
function observerAlreadyRecorded(error: unknown): boolean {
  const message = rpcMessage(error);
  return /not supported/i.test(message) && /pending_anchor/i.test(message);
}

function platformHasPayment(tx: ApTransaction, payment: IncomingPayment, row: WithdrawRow): boolean {
  if (tx.status !== "pending_anchor") return false;
  const hashSeen = (tx.stellar_transactions ?? []).some((item) => item.id === payment.transaction_hash);
  const amountAndMemo = Boolean(tx.memo === row.memo && tx.amount_in && sameAmount(tx.amount_in.amount, row.amount));
  return hashSeen || amountAndMemo;
}

function fundsRecorded(tx: ApTransaction, row: WithdrawRow): boolean {
  if ((tx.stellar_transactions ?? []).some((item) => item.id)) return true;
  if (tx.status !== "pending_anchor") return false;
  return Boolean(tx.memo === row.memo && tx.amount_in && sameAmount(tx.amount_in.amount, row.amount));
}

async function fail(deps: WithdrawWatchDeps, transactionId: string, message: string): Promise<void> {
  deps.store.patchWithdraw(transactionId, { state: "error", error: message });
  deps.log("withdraw_error", { transactionId, message });
  await deps.platform.rpc("notify_transaction_error", { transaction_id: transactionId, message });
}

async function markReceived(deps: WithdrawWatchDeps, transactionId: string, hash: string): Promise<void> {
  deps.store.patchWithdraw(transactionId, { state: "received", stellar_tx: hash, error: null, attempts: 0 });
}

async function noteReceived(deps: WithdrawWatchDeps, row: WithdrawRow, payment: IncomingPayment): Promise<void> {
  const seen = await deps.platform.getTransaction(row.transaction_id);
  if (platformHasPayment(seen, payment, row)) {
    await markReceived(deps, row.transaction_id, payment.transaction_hash);
    return;
  }
  if (seen.status !== "pending_user_transfer_start") {
    throw new Error(`Withdrawal ${row.transaction_id} is ${seen.status}, so the payment cannot be recorded yet.`);
  }
  try {
    await deps.platform.rpc("notify_onchain_funds_received", {
      transaction_id: row.transaction_id,
      message: "KGHS received",
      stellar_transaction_id: payment.transaction_hash,
      amount_in: { amount: row.amount, asset: `stellar:${deps.assetCode}:${deps.assetIssuer}` },
      amount_out: { amount: row.amount, asset: "iso4217:GHS" },
      fee_details: { total: "0", asset: `stellar:${deps.assetCode}:${deps.assetIssuer}` },
    });
  } catch (error) {
    if (!observerAlreadyRecorded(error)) throw error;
    const again = await deps.platform.getTransaction(row.transaction_id);
    if (!platformHasPayment(again, payment, row)) throw error;
  }
  await markReceived(deps, row.transaction_id, payment.transaction_hash);
}

async function advance(deps: WithdrawWatchDeps, row: WithdrawRow, payment: IncomingPayment): Promise<void> {
  let current = deps.store.withdraw(row.transaction_id) ?? row;
  if (current.state === "awaiting") {
    await noteReceived(deps, current, payment);
    current = deps.store.withdraw(current.transaction_id) ?? current;
  }
  if (current.state === "received") {
    const stroops = ghsToStroops(current.amount);
    const burnHash = await deps.treasury.burn(stroops, current.transaction_id);
    deps.store.patchWithdraw(current.transaction_id, { state: "burned", burn_hash: burnHash });
    current = deps.store.withdraw(current.transaction_id) ?? current;
  }
  if (current.state === "burned") {
    const recipient = await deps.paystack.createMomoRecipient({
      name: "KwanPass rider",
      phone: current.phone,
      provider: current.provider as "MTN" | "VOD" | "ATL",
    });
    if (!recipient.data?.recipient_code) throw new Error(recipient.message || "Paystack did not create a MoMo recipient.");
    const transfer = await deps.paystack.transfer({
      amount: Number(ghsToStroops(current.amount) / 100_000n),
      recipient: recipient.data.recipient_code,
      reference: current.transaction_id,
      reason: `KwanPass withdraw ${current.transaction_id}`,
    });
    if (!transfer.data?.transfer_code) throw new Error(transfer.message || "Paystack did not start the test transfer.");
    await deps.platform.rpc("notify_offchain_funds_sent", {
      transaction_id: current.transaction_id,
      message: "Paystack test transfer started. No real cedis moved.",
      external_transaction_id: transfer.data.transfer_code,
    });
    deps.store.patchWithdraw(current.transaction_id, { state: "sent", transfer_code: transfer.data.transfer_code, error: null });
  }
}

async function settlePayment(deps: WithdrawWatchDeps, payment: IncomingPayment): Promise<"done" | "retry"> {
  const incoming = (payment.type ?? "payment") === "payment" && payment.to === deps.distributionAccount;
  const row = incoming && payment.memo ? deps.store.withdrawByMemo(payment.memo) : null;
  if (!row || row.state === "sent" || row.state === "error") return "done";
  const problem = mismatch(payment, row, deps);
  if (problem) {
    await fail(deps, row.transaction_id, problem);
    return "done";
  }
  try {
    await advance(deps, row, payment);
    return "done";
  } catch (error) {
    const message = rpcMessage(error);
    const attempts = deps.store.noteWithdrawAttempt(row.transaction_id, message);
    deps.log("withdraw_retry", { transactionId: row.transaction_id, attempts, message });
    if (attempts >= MAX_WITHDRAW_ATTEMPTS) {
      await fail(deps, row.transaction_id, message);
      return "done";
    }
    return "retry";
  }
}

async function resumeOpen(deps: WithdrawWatchDeps): Promise<void> {
  for (const state of ["received", "burned"] as const) {
    for (const row of deps.store.withdrawsByState(state)) {
      const payment: IncomingPayment = {
        paging_token: "",
        transaction_hash: row.stellar_tx ?? "",
        from: "",
        to: deps.distributionAccount,
        amount: row.amount,
        memo: row.memo,
      };
      try {
        await advance(deps, row, payment);
      } catch (error) {
        const message = rpcMessage(error);
        const attempts = deps.store.noteWithdrawAttempt(row.transaction_id, message);
        if (attempts >= MAX_WITHDRAW_ATTEMPTS) await fail(deps, row.transaction_id, message);
      }
    }
  }
}

/** Error rows whose KGHS is already on the platform, with no burn yet. Anchor Platform 5.0.1 moves error/expired back to pending_anchor. */
async function recoverErrors(deps: WithdrawWatchDeps): Promise<void> {
  for (const row of deps.store.withdrawsByState("error")) {
    if (row.burn_hash || row.error?.startsWith("Payment ")) continue;
    let tx: ApTransaction;
    try {
      tx = await deps.platform.getTransaction(row.transaction_id);
    } catch (error) {
      deps.log("withdraw_retry", { transactionId: row.transaction_id, message: rpcMessage(error) });
      continue;
    }
    if (!fundsRecorded(tx, row)) continue;
    if (tx.status === "error" || tx.status === "expired") {
      await deps.platform.rpc("notify_transaction_recovery", {
        transaction_id: row.transaction_id,
        message: "Resuming the withdrawal. The KGHS payment is already on the distribution account.",
      });
    }
    const hash = tx.stellar_transactions?.find((item) => item.id)?.id ?? row.stellar_tx ?? "";
    deps.store.patchWithdraw(row.transaction_id, { state: "received", stellar_tx: hash || null, error: null, attempts: 0 });
    const current = deps.store.withdraw(row.transaction_id);
    if (!current) continue;
    try {
      await advance(deps, current, {
        paging_token: "",
        transaction_hash: hash,
        from: "",
        to: deps.distributionAccount,
        amount: current.amount,
        memo: current.memo,
      });
    } catch (error) {
      const message = rpcMessage(error);
      const attempts = deps.store.noteWithdrawAttempt(row.transaction_id, message);
      if (attempts >= MAX_WITHDRAW_ATTEMPTS) await fail(deps, row.transaction_id, message);
    }
  }
}

/**
 * One pass over new Horizon payments, then any withdrawal the platform already holds.
 * The platform observer owns the receipt when it is enabled, so a pending_anchor tx is not notified again.
 * A sender, asset, or amount mismatch is terminal. A platform, Horizon, or Paystack failure is retried.
 */
export async function pollWithdrawals(deps: WithdrawWatchDeps): Promise<void> {
  await recoverErrors(deps);
  await resumeOpen(deps);
  const batch = await deps.payments(deps.store.withdrawCursor());
  for (const payment of batch) {
    if (deps.store.hasWithdrawPayment(payment.paging_token)) {
      deps.store.setWithdrawCursor(payment.paging_token);
      continue;
    }
    const outcome = await settlePayment(deps, payment);
    if (outcome === "retry") return;
    deps.store.markWithdrawPayment(payment.paging_token, payment.transaction_hash);
    deps.store.setWithdrawCursor(payment.paging_token);
  }
}

/** Payments into `account`, oldest first, with the transaction memo attached. */
export function horizonIncomingPayments(horizonUrl: string, fetchImpl: typeof fetch = fetch): (account: string, cursor: string) => Promise<IncomingPayment[]> {
  return async (account, cursor) => {
    const url = new URL(`/accounts/${account}/payments`, horizonUrl);
    url.searchParams.set("order", "asc");
    url.searchParams.set("limit", "100");
    if (cursor) url.searchParams.set("cursor", cursor);
    const res = await fetchImpl(url);
    if (!res.ok) throw new Error(`horizon payments ${res.status}`);
    const body = (await res.json()) as { _embedded?: { records?: HorizonPaymentOp[] } };
    const records = body._embedded?.records ?? [];
    const out: IncomingPayment[] = [];
    for (const op of records) {
      let memo: string | undefined;
      let memoType: string | undefined;
      if (op.transaction_hash) {
        const txUrl = new URL(`/transactions/${op.transaction_hash}`, horizonUrl);
        const txRes = await fetchImpl(txUrl);
        if (txRes.ok) {
          const tx = (await txRes.json()) as { memo?: string | null; memo_type?: string; successful?: boolean };
          if (tx.successful !== false) {
            memo = tx.memo ?? undefined;
            memoType = tx.memo_type;
          }
        }
      }
      out.push({
        paging_token: op.paging_token,
        transaction_hash: op.transaction_hash,
        from: op.from ?? op.source_account ?? "",
        to: op.to ?? "",
        amount: op.amount ?? "0",
        asset_code: op.asset_code,
        asset_issuer: op.asset_issuer,
        memo,
        memo_type: memoType,
        type: op.type,
      });
    }
    return out;
  };
}

interface HorizonPaymentOp {
  paging_token: string;
  transaction_hash: string;
  type?: string;
  from?: string;
  to?: string;
  source_account?: string;
  amount?: string;
  asset_code?: string;
  asset_issuer?: string;
}
