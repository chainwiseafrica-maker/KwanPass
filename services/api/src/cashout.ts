/** Refuse a cash-out that would move more than the rider asked for. */
export function cashoutAmountError(requested: bigint, pending: bigint): string | null {
  if (requested <= 0n) return "Enter an amount greater than zero.";
  if (pending < 0n) return "The pending balance is unavailable.";
  if (requested > pending) return "That amount is above the pending balance.";
  if (requested < pending) {
    return "Cash out the full pending balance. A smaller amount is not sent, so the rest is not moved.";
  }
  return null;
}
