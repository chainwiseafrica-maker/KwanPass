/** Enough cap left for a bus tap and a discounted train tap. */
export function hasPitchRoom(
  spent: bigint,
  dailyCap: bigint,
  busFare: bigint,
  trainFare: bigint,
  discountBps: number,
): boolean {
  if (spent < 0n || dailyCap < spent) return false;
  if (discountBps < 0 || discountBps > 10_000) return false;
  const discounted = (trainFare * BigInt(10_000 - discountBps)) / 10_000n;
  return dailyCap - spent >= busFare + discounted;
}

export const DEMO_CARD_START = 1001;
export const DEMO_CARD_END = 1040;

export function nextDemoCard(current: number): number[] {
  const ids: number[] = [];
  const start = Number.isInteger(current) ? current : DEMO_CARD_START - 1;
  for (let id = start + 1; id <= DEMO_CARD_END; id += 1) ids.push(id);
  for (let id = DEMO_CARD_START; id <= start && id <= DEMO_CARD_END; id += 1) ids.push(id);
  return ids;
}
