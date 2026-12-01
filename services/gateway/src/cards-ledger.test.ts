import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { IssuedCards, MAX_CARDS_PER_WALLET } from "./cards.js";

describe("IssuedCards multi-card ledger", () => {
  it("keeps up to five cards and records replace / freeze", () => {
    const file = path.join(mkdtempSync(path.join(tmpdir(), "kp-")), "issued.json");
    const store = new IssuedCards(file);
    store.set("CWALLET", 7_000_001n);
    store.set("CWALLET", 7_000_002n);
    expect(store.list("CWALLET")).toEqual([7_000_001n, 7_000_002n]);
    expect(store.get("CWALLET")).toBe(7_000_002n);
    expect(store.count("CWALLET")).toBe(2);
    expect(MAX_CARDS_PER_WALLET).toBe(5);

    store.noteFreeze(7_000_001n, "CWALLET", "owner", "lost phone");
    expect(store.freezeBy(7_000_001n)).toBe("owner");
    const audit = store.noteReplace(7_000_001n, 7_000_003n, "CWALLET", "lost");
    expect(audit.status).toBe("replaced");
    expect(audit.replaced_by).toBe("7000003");
    expect(store.list("CWALLET").map(String)).toContain("7000003");

    const again = new IssuedCards(file);
    expect(again.list("CWALLET").length).toBe(3);
    expect(again.auditFor(7_000_001n)?.status).toBe("replaced");
  });
});
