const MAX_CARD = 18_446_744_073_709_551_615n;
const CARD_RE = /^(0|[1-9]\d{0,19})$/;

export function parseCardId(input: string): bigint {
  const trimmed = input.trim();
  if (!CARD_RE.test(trimmed)) {
    throw new Error("Enter the card number using digits only.");
  }
  const id = BigInt(trimmed);
  if (id > MAX_CARD) {
    throw new Error("That card number does not fit in a card id.");
  }
  return id;
}

/** Canonical QR text for a custodial card. */
export function encodeCardPayload(card: bigint | string): string {
  const id = typeof card === "bigint" ? card : parseCardId(card);
  if (id < 0n || id > MAX_CARD) {
    throw new Error("That card number does not fit in a card id.");
  }
  return `kwanpass:1:${id.toString()}`;
}

export function decodeCardPayload(payload: string): bigint {
  const match = /^kwanpass:1:([0-9]+)$/.exec(payload.trim());
  if (!match) {
    throw new Error("This QR is not a KwanPass card.");
  }
  return parseCardId(match[1]);
}
