export interface PendingTopUp { id: string; url: string; card: string; amount: string }
export interface CreditReceipt { card: string; amount: string; paymentHash: string; hash: string }
export interface TopUpStatus { status: string; stellar_transaction_id?: string; credit?: CreditReceipt | null }
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
export function topUpKey(network: string, fare: string, card: string): string {
  return `kwanpass.topup.v1:${encodeURIComponent(network)}:${fare}:${card}`;
}
export function savePendingTopUp(key: string, value: PendingTopUp, storage: Store = localStorage): void {
  storage.setItem(key, JSON.stringify(value));
}
export function loadPendingTopUp(key: string, storage?: Store): PendingTopUp | null {
  try {
    const value = JSON.parse((storage ?? localStorage).getItem(key) ?? "null") as PendingTopUp | null;
    if (!value || !/^[0-9a-f-]{8,64}$/.test(value.id) || !/^\d+$/.test(value.card) || !/^\d+(\.\d{1,2})?$/.test(value.amount)) return null;
    if (!/^https?:$/.test(new URL(value.url).protocol)) return null;
    return value;
  } catch { return null; }
}
export function clearPendingTopUp(key: string, storage?: Store): void {
  try { (storage ?? localStorage).removeItem(key); } catch { /* Next read rechecks this payment safely. */ }
}
export function confirmedCredit(pending: PendingTopUp, status: TopUpStatus): CreditReceipt | null {
  const credit = status.credit;
  if (status.status !== "completed" || !credit || credit.card !== pending.card || credit.paymentHash !== status.stellar_transaction_id || !credit.hash || !/^\d+$/.test(credit.amount) || BigInt(credit.amount) <= 0n) return null;
  return credit;
}
