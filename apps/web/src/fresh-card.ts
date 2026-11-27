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

/** Balance for a bus fare plus the discounted train fare. At the published fares that is GHS 9. */
export function hasRideBalance(
  balance: bigint,
  busFare: bigint,
  trainFare: bigint,
  discountBps: number,
): boolean {
  if (balance < 0n || discountBps < 0 || discountBps > 10_000) return false;
  const discounted = (trainFare * BigInt(10_000 - discountBps)) / 10_000n;
  return balance >= busFare + discounted;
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

export const FRESH_CARD_NOTICE = "kwanpass-fresh-notice";

export const CAP_RESET_NOTE =
  "The bus and train cap resets at 00:00 UTC. A taxi is charged in full and does not use this cap.";

export const ALL_CARDS_EXHAUSTED =
  `No card from ${DEMO_CARD_START} to ${DEMO_CARD_END} has both cap room and enough balance for a bus and a discounted train. The cap resets at 00:00 UTC. A taxi is charged in full and does not use this cap.`;

export function switchedCardNotice(_from: number, to: number): string {
  return `using:${to}`;
}

/** The contract text is for logs. The rider sees when the cap returns. */
export function presentCapError(message: string): string {
  if (message === "Daily cap reached") {
    return `This card has used today's bus and train cap. ${CAP_RESET_NOTE} Choose another card, or wait for the reset.`;
  }
  return message;
}

export interface FreshChoice {
  card: number;
  from: number;
  switched: boolean;
  exhausted: boolean;
}

/** Walk 1001–1040, current card first, and stop at the first card with room. */
export async function chooseFreshCard(
  current: number,
  room: (card: number) => Promise<boolean>,
): Promise<FreshChoice> {
  const start = Number.isInteger(current) && current >= DEMO_CARD_START && current <= DEMO_CARD_END
    ? current
    : DEMO_CARD_START;
  const order: number[] = [];
  const seen = new Set<number>();
  for (const id of [start, ...nextDemoCard(start)]) {
    if (!Number.isInteger(id) || id < DEMO_CARD_START || id > DEMO_CARD_END || seen.has(id)) continue;
    seen.add(id);
    order.push(id);
  }
  const width = 8;
  for (let index = 0; index < order.length; index += width) {
    const slice = order.slice(index, index + width);
    const flags = await Promise.all(slice.map((id) => room(id)));
    const hit = slice.find((_, offset) => flags[offset]);
    if (hit !== undefined) {
      return { card: hit, from: start, switched: hit !== start, exhausted: false };
    }
  }
  return { card: start, from: start, switched: false, exhausted: true };
}
