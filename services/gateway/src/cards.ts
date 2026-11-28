import { createHmac, timingSafeEqual } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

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

/** Pick a random card id in the virtual-card range (7,000,000 to 7,999,999). */
export function randomVirtualCard(rand: () => number = Math.random): bigint {
  return 7_000_000n + BigInt(Math.floor(rand() * 1_000_000));
}

/** Remembers which wallet already got a virtual card, so one wallet gets one card. */
export class IssuedCards {
  private map: Record<string, string> = {};
  constructor(private path?: string) {
    if (!path) return;
    try {
      this.map = JSON.parse(readFileSync(path, "utf8")) as Record<string, string>;
    } catch {
      this.map = {};
    }
  }
  get(owner: string): bigint | null {
    const card = this.map[owner];
    return card ? BigInt(card) : null;
  }
  set(owner: string, card: bigint): void {
    this.map[owner] = card.toString();
    if (!this.path) return;
    mkdirSync(dirname(this.path), { recursive: true });
    writeFileSync(this.path, JSON.stringify(this.map, null, 1));
  }
}
