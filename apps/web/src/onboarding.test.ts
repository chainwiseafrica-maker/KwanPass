import { beforeEach, describe, expect, it } from "vitest";
import { loadOnboarding, ONBOARDING_KEY, saveOnboarding, shortAddress, stepFor } from "./onboarding";

describe("onboarding steps", () => {
  it("walks wallet, card, top-up, done", () => {
    expect(stepFor({})).toBe("wallet");
    expect(stepFor({ wallet: "C1" })).toBe("card");
    expect(stepFor({ wallet: "C1", card: "7000001" })).toBe("topup");
    expect(stepFor({ wallet: "C1", card: "7000001", topupTx: "ab" })).toBe("done");
    expect(stepFor({ wallet: "C1", card: "7000001", skippedTopUp: true })).toBe("done");
  });
  it("never skips the wallet, even with a card saved", () => {
    expect(stepFor({ card: "7000001", topupTx: "ab" })).toBe("wallet");
  });
  it("shortens addresses", () => {
    expect(shortAddress("CDIAEAJFEVGRV5BX5OMEOQKO5ISNPLN7CCFII7E7H6VZE7QRRUXFOXA7")).toBe("CDIA…OXA7");
  });
});

describe("onboarding storage", () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    };
  });
  it("round-trips progress and survives junk", () => {
    saveOnboarding({ wallet: "C1", card: "7000001" });
    expect(loadOnboarding()).toEqual({ wallet: "C1", card: "7000001" });
    store.set(ONBOARDING_KEY, "{not json");
    expect(loadOnboarding()).toEqual({});
  });
});
