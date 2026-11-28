import { createHmac, timingSafeEqual } from "node:crypto";

/** 128-bit possession proof printed / written on a physical card (NFC NDEF or QR). */
export function cardProof(secret: string, card: bigint): string {
  return createHmac("sha256", secret).update(`kwanpass-card:v2:${card.toString()}`).digest("hex").slice(0, 32);
}

export function verifyCardProof(secret: string, card: bigint, proof: string): boolean {
  if (!/^[0-9a-f]{32}$/.test(proof)) return false;
  const want = Buffer.from(cardProof(secret, card), "hex");
  const got = Buffer.from(proof, "hex");
  return want.length === got.length && timingSafeEqual(want, got);
}
