/** Share of the bus-and-train cap already used, from 0 to 100. */
export function capShare(spent: bigint, cap: bigint): number {
  if (cap <= 0n || spent <= 0n) return 0;
  if (spent >= cap) return 100;
  return Number((spent * 10_000n) / cap) / 100;
}

export function capLeft(spent: bigint, cap: bigint): bigint {
  if (cap <= 0n || spent >= cap) return 0n;
  return cap - spent;
}
