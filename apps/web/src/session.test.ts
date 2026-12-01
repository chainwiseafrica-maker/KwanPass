import { beforeEach, describe, expect, it } from "vitest";
import { DEMO_CARD_KEY } from "./demo-card";
import { ONBOARDING_KEY } from "./onboarding";
import { clearLocalRiderSession } from "./session";

const store = new Map<string, string>();
(globalThis as { localStorage?: Storage }).localStorage = {
  getItem: (key) => store.get(key) ?? null,
  setItem: (key, value) => { store.set(key, value); },
  removeItem: (key) => { store.delete(key); },
  clear: () => store.clear(),
  key: (index) => [...store.keys()][index] ?? null,
  get length() { return store.size; },
} as Storage;

describe("clearLocalRiderSession", () => {
  beforeEach(() => store.clear());

  it("removes the local card, onboarding, and pending top-ups", () => {
    localStorage.setItem(DEMO_CARD_KEY, "7047447");
    localStorage.setItem("kwanpass.wallet.card", "7047447");
    localStorage.setItem(ONBOARDING_KEY, JSON.stringify({ role: "rider", card: "7047447", wallet: "CABC" }));
    localStorage.setItem("kwanpass.topup.v1:testnet:fare:7047447", JSON.stringify({ id: "x" }));
    localStorage.setItem("kwanpass.signin.rider", "passkey");
    clearLocalRiderSession();
    expect(localStorage.getItem(DEMO_CARD_KEY)).toBeNull();
    expect(localStorage.getItem("kwanpass.wallet.card")).toBeNull();
    expect(localStorage.getItem(ONBOARDING_KEY)).toBeNull();
    expect(localStorage.getItem("kwanpass.topup.v1:testnet:fare:7047447")).toBeNull();
    expect(localStorage.getItem("kwanpass.signin.rider")).toBeNull();
  });
});
