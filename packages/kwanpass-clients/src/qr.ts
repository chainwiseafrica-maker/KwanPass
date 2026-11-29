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
  return decodeCardTag(payload).card;
}

/**
 * Physical card / NFC tag payload. v1 is `kwanpass:1:<card>` (QR only).
 * v2 is `kwanpass:2:<card>:<proof>` where proof is a 32-hex-char HMAC the
 * issuer writes onto the card. The proof lets a rider prove possession of the
 * card when binding it to a passkey wallet; taps only need the card id.
 */
export function decodeCardTag(payload: string): { card: bigint; proof: string | null } {
  const text = payload.trim();
  const v1 = /^kwanpass:1:([0-9]+)$/.exec(text);
  if (v1) return { card: parseCardId(v1[1]), proof: null };
  const v2 = /^kwanpass:2:([0-9]+):([0-9a-f]{32})$/.exec(text);
  if (v2) return { card: parseCardId(v2[1]), proof: v2[2] };
  const v3 = /^kwanpass:3:([0-9]+):([0-9a-f]{16})$/.exec(text);
  if (v3) return { card: parseCardId(v3[1]), proof: v3[2] };
  throw new Error("This is not a KwanPass card.");
}

/** A fresh challenge the card holder's device shows. A typed card number is not one of these. */
export function encodeCardChallenge(card: bigint | string, nonce: string): string {
  const id = typeof card === "bigint" ? card : parseCardId(card);
  if (!/^[0-9a-f]{16}$/.test(nonce)) throw new Error("Card challenge must be 16 hex characters.");
  return `kwanpass:3:${id.toString()}:${nonce}`;
}

/**
 * A card that was just presented: a holder challenge (`kwanpass:3`) or a
 * physical tag with its proof (`kwanpass:2`). A bare number or a v1 QR is not.
 */
export function presentationOf(payload: string): { card: bigint; nonce: string } | null {
  const text = payload.trim();
  const v3 = /^kwanpass:3:([0-9]+):([0-9a-f]{16})$/.exec(text);
  if (v3) return { card: parseCardId(v3[1]), nonce: v3[2] };
  const v2 = /^kwanpass:2:([0-9]+):([0-9a-f]{32})$/.exec(text);
  if (v2) return { card: parseCardId(v2[1]), nonce: v2[2] };
  return null;
}

export function encodeCardTag(card: bigint | string, proof: string): string {
  const id = typeof card === "bigint" ? card : parseCardId(card);
  if (!/^[0-9a-f]{32}$/.test(proof)) throw new Error("Card proof must be 32 hex characters.");
  return `kwanpass:2:${id.toString()}:${proof}`;
}
