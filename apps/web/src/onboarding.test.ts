import { beforeEach, describe, expect, it } from "vitest";
import {
  driverDone,
  homeFor,
  loadOnboarding,
  markIdentitySubmitted,
  ONBOARDING_KEY,
  riderDone,
  saveOnboarding,
  shortAddress,
  shownStep,
  stepFor,
  type Onboarding,
} from "./onboarding";

const driver = {
  fullName: "Ama Mensah",
  phone: "0241234567",
  momo: "0201234567",
  vehicle: "GR 1234-21",
  permit: "TP-10482",
};

function rider(patch: Onboarding = {}): Onboarding {
  return { role: "rider", ...patch };
}

describe("role routing", () => {
  it("asks for a role before a passkey, even when a card is already saved", () => {
    expect(stepFor({})).toBe("role");
    expect(stepFor({ card: "7000001", topupTx: "ab" })).toBe("role");
    expect(homeFor({})).toBe("/start");
  });

  it("walks a rider from passkey to card, then add money, then home", () => {
    expect(stepFor(rider())).toBe("passkey");
    expect(stepFor(rider({ wallet: "C1" }))).toBe("card");
    expect(stepFor(rider({ wallet: "C1", card: "7000001" }))).toBe("card");
    expect(stepFor(rider({ wallet: "C1", card: "7000001", cardSeen: true }))).toBe("topup");
    expect(stepFor(rider({ wallet: "C1", card: "7000001", cardSeen: true, topupTx: "ab" }))).toBe("done");
    expect(stepFor(rider({ wallet: "C1", card: "7000001", cardSeen: true, skippedTopUp: true }))).toBe("done");
    expect(riderDone(rider({ wallet: "C1", card: "7000001", cardSeen: true, skippedTopUp: true }))).toBe(true);
    expect(homeFor(rider({ wallet: "C1", card: "7000001", cardSeen: true, topupTx: "ab" }))).toBe("/card");
  });

  it("walks a driver through details, identity, and this phone before the meter home", () => {
    const base = { role: "driver" as const, wallet: "C1" };
    expect(stepFor({ role: "driver" })).toBe("passkey");
    expect(stepFor(base)).toBe("details");
    expect(stepFor({ ...base, driver })).toBe("identity");
    expect(stepFor({ ...base, driver, identitySubmitted: true })).toBe("meter");
    expect(stepFor({ ...base, driver, identitySubmitted: true, meterReady: true })).toBe("done");
    expect(driverDone({ ...base, driver, identitySubmitted: true, meterReady: true })).toBe(true);
    expect(homeFor({ ...base, driver, identitySubmitted: true, meterReady: true })).toBe("/driver");
    expect(driverDone({ ...base, driver, identitySubmitted: true })).toBe(false);
  });

  it("skips the passkey step once a signed-in wallet is attached to driver setup", () => {
    expect(stepFor({ role: "driver", wallet: "CAMA" })).toBe("details");
    expect(stepFor({ role: "rider", wallet: "CAMA", card: "1", cardSeen: true, skippedTopUp: true })).toBe("done");
  });

  it("returns to the role picker on change, and opens a rider card for a driver who asks", () => {
    const driving = { role: "driver" as const, wallet: "C1", driver, identitySubmitted: true, meterReady: true };
    expect(shownStep(driving, { change: true })).toBe("role");
    expect(shownStep(driving, { intent: "rider-card" })).toBe("card");
    expect(shownStep({ ...driving, card: "7000001", cardSeen: true }, { intent: "rider-card" })).toBe("done");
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
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
      removeItem: (key: string) => void store.delete(key),
    };
  });
  it("round-trips progress and survives junk", () => {
    saveOnboarding({ role: "rider", wallet: "C1", card: "7000001", phone: "0241234567" });
    expect(loadOnboarding()).toEqual({ role: "rider", wallet: "C1", card: "7000001", phone: "0241234567" });
    store.set(ONBOARDING_KEY, "{not json");
    expect(loadOnboarding()).toEqual({});
  });

  it("records a finished driver check so the meter is not sent back to identity", () => {
    saveOnboarding({ role: "driver", wallet: "C1", driver, meterReady: true });
    expect(driverDone(loadOnboarding())).toBe(false);
    expect(stepFor(loadOnboarding())).toBe("identity");
    markIdentitySubmitted();
    expect(loadOnboarding().identitySubmitted).toBe(true);
    expect(stepFor(loadOnboarding())).toBe("done");
    expect(driverDone(loadOnboarding())).toBe(true);
  });

  it("keeps driver setup per signed-in wallet so another passkey does not inherit the name", () => {
    saveOnboarding({ role: "driver", wallet: "CESI", holder: "Esi Fresh", driver: { ...driver, fullName: "Esi Fresh" }, identitySubmitted: true, meterReady: true });
    expect(driverDone(loadOnboarding("CESI"))).toBe(true);
    expect(loadOnboarding("CESI").holder).toBe("Esi Fresh");
    expect(loadOnboarding("CNEW")).toEqual({ wallet: "CNEW" });
    expect(driverDone(loadOnboarding("CNEW"))).toBe(false);
  });
});

