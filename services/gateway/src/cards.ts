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

export const MAX_CARDS_PER_WALLET = 5;

export type CardStatus = "active" | "replaced" | "blocked";
export type FreezeBy = "owner" | "ops";

/** Audit row for replace / freeze (B2-6). Survives gateway restarts when path is set. */
export interface CardAudit {
  card: string;
  owner_wallet: string;
  status: CardStatus;
  replaced_by?: string;
  reason?: string;
  frozen_by?: FreezeBy | null;
  at: string;
}

export type CardsStoreShape = {
  /** owner → card ids (newest last). Legacy files used a single string. */
  byOwner: Record<string, string[]>;
  audit: CardAudit[];
};

type StoreShape = CardsStoreShape;

export type CardsRemotePersist = {
  load: () => StoreShape;
  save: (store: StoreShape) => void;
};

function loadStore(path?: string): StoreShape {
  if (!path) return { byOwner: {}, audit: [] };
  try {
    const raw = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
    // Legacy: { "CWALLET": "7000123" }
    if (!raw.byOwner && !raw.audit) {
      const byOwner: Record<string, string[]> = {};
      for (const [owner, card] of Object.entries(raw)) {
        if (typeof card === "string") byOwner[owner] = [card];
      }
      return { byOwner, audit: [] };
    }
    const shaped = raw as Partial<StoreShape>;
    const byOwner: Record<string, string[]> = {};
    for (const [owner, cards] of Object.entries(shaped.byOwner ?? {})) {
      byOwner[owner] = Array.isArray(cards) ? cards.map(String) : [String(cards)];
    }
    return { byOwner, audit: Array.isArray(shaped.audit) ? shaped.audit : [] };
  } catch {
    return { byOwner: {}, audit: [] };
  }
}

/**
 * Remembers virtual cards per passkey wallet (up to MAX_CARDS_PER_WALLET) and
 * an audit trail for freeze / replace (B2-6).
 */
export class IssuedCards {
  private store: StoreShape;
  constructor(private path?: string, private remote?: CardsRemotePersist) {
    this.store = remote?.load() ?? loadStore(path);
    // Seed file from remote (or the reverse) so a cold disk still has a local copy.
    if (remote && path) {
      try {
        mkdirSync(dirname(path), { recursive: true });
        writeFileSync(path, JSON.stringify(this.store, null, 1));
      } catch {
        // Disk may be read-only; remote is the source of truth.
      }
    }
  }

  private persist(): void {
    if (this.path) {
      try {
        mkdirSync(dirname(this.path), { recursive: true });
        writeFileSync(this.path, JSON.stringify(this.store, null, 1));
      } catch {
        // Fall through to remote.
      }
    }
    this.remote?.save(this.store);
  }

  /** Primary (newest active) card for a wallet, or null. */
  get(owner: string): bigint | null {
    const list = this.list(owner);
    return list.length ? list[list.length - 1]! : null;
  }

  list(owner: string): bigint[] {
    return (this.store.byOwner[owner] ?? []).map((c) => BigInt(c));
  }

  count(owner: string): number {
    return this.list(owner).length;
  }

  set(owner: string, card: bigint): void {
    const key = card.toString();
    const current = this.store.byOwner[owner] ?? [];
    if (!current.includes(key)) current.push(key);
    this.store.byOwner[owner] = current;
    this.upsertAudit({
      card: key,
      owner_wallet: owner,
      status: "active",
      at: new Date().toISOString(),
    });
    this.persist();
  }

  noteFreeze(card: bigint, owner: string, by: FreezeBy, reason?: string): CardAudit {
    const row = this.upsertAudit({
      card: card.toString(),
      owner_wallet: owner,
      status: "blocked",
      frozen_by: by,
      reason,
      at: new Date().toISOString(),
    });
    this.persist();
    return row;
  }

  noteUnfreeze(card: bigint, owner: string): CardAudit {
    const row = this.upsertAudit({
      card: card.toString(),
      owner_wallet: owner,
      status: "active",
      frozen_by: null,
      at: new Date().toISOString(),
    });
    this.persist();
    return row;
  }

  noteReplace(oldCard: bigint, newCard: bigint, owner: string, reason: string): CardAudit {
    const row = this.upsertAudit({
      card: oldCard.toString(),
      owner_wallet: owner,
      status: "replaced",
      replaced_by: newCard.toString(),
      reason,
      frozen_by: "owner",
      at: new Date().toISOString(),
    });
    this.set(owner, newCard);
    this.persist();
    return row;
  }

  freezeBy(card: bigint): FreezeBy | null | undefined {
    const row = this.auditFor(card);
    return row?.frozen_by;
  }

  auditFor(card: bigint): CardAudit | undefined {
    const key = card.toString();
    for (let i = this.store.audit.length - 1; i >= 0; i -= 1) {
      if (this.store.audit[i]!.card === key) return this.store.audit[i];
    }
    return undefined;
  }

  private upsertAudit(next: CardAudit): CardAudit {
    const idx = this.store.audit.findIndex((row) => row.card === next.card);
    if (idx >= 0) {
      const prev = this.store.audit[idx]!;
      const merged: CardAudit = {
        ...prev,
        ...next,
        replaced_by: next.replaced_by ?? prev.replaced_by,
        reason: next.reason ?? prev.reason,
      };
      this.store.audit[idx] = merged;
      return merged;
    }
    this.store.audit.push(next);
    return next;
  }
}
