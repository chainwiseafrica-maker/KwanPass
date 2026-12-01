import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import { ONBOARDING_KEY } from "../onboarding";
import { DriverEntry } from "./DriverEntry";
import { ValidatorPage } from "./Validator";

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  };
});

function html(node: ReactNode, path: string) {
  return renderToStaticMarkup(<MemoryRouter initialEntries={[path]}>{node}</MemoryRouter>);
}

describe("phone jobs", () => {
  it("puts the card field before Charge and keeps enrolment off the tap screen", () => {
    const page = html(<ValidatorPage />, "/validator");
    expect(page.indexOf("card-manual")).toBeLessThan(page.indexOf("tap-submit"));
    expect(page).toContain("data-testid=\"tap-submit\"");
    expect(page).toContain("enrol-slot");
    expect(page).toContain('data-testid="present-typed-card"');
    expect(page).toContain("Use this number");
    expect(page).not.toContain("demo");
    expect(page).not.toContain("Hand this key to an operator");
    const setup = html(<ValidatorPage />, "/validator/setup");
    expect(setup).toContain("Phone setup");
    expect(setup).not.toContain("Charge tap");
  });

  it("keeps one charge column, a waiting charge button, and folds the extra tools", () => {
    const page = html(<ValidatorPage />, "/validator");
    expect(page).toContain('data-state="waiting"');
    expect(page).toContain('data-testid="present-tap"');
    expect(page).toContain('data-testid="present-scan"');
    expect(page).toContain('data-testid="present-type"');
    expect(page.indexOf("card-manual")).toBeLessThan(page.indexOf("tap-submit"));
    expect(page.indexOf("tap-submit")).toBeLessThan(page.indexOf("more-tools"));
    expect(page.indexOf("more-tools")).toBeLessThan(page.indexOf("offline-toggle"));
    expect(page.indexOf("offline-toggle")).toBeLessThan(page.indexOf('data-testid="km"'));
    expect(page.indexOf('data-testid="km"')).toBeLessThan(page.indexOf("snapshot-refresh"));
    const presentAt = page.indexOf("present-browser-card");
    expect(page.lastIndexOf("<button", presentAt)).toBeGreaterThan(page.lastIndexOf("<a", presentAt));
    expect(page).toContain("Waiting taps");
    expect(page).not.toContain("split-2");
    expect(page).not.toMatch(/Outbox|sponsored|device key|relay pays/);
    expect(page).not.toContain("Set up this phone");
  });

  it("gates the meter on sign-in and keeps the preset trip off the page", () => {
    store.set(ONBOARDING_KEY, JSON.stringify({
      role: "driver",
      wallet: "C1",
      driver: { fullName: "Ama Mensah", phone: "0241234567", momo: "0201234567", vehicle: "GR 1234-21", permit: "TP-10482" },
      identitySubmitted: true,
      meterReady: true,
    }));
    const page = html(<DriverEntry />, "/driver");
    expect(page).toContain("Driver sign-in");
    expect(page).toContain("Use my rider card");
    expect(page).toContain('data-can-go-online="false"');
    expect(page).not.toContain("3.2 km");
    expect(page).not.toContain("demo");
    expect(page).not.toContain("Use a Stellar app instead");
    const payout = html(<DriverEntry />, "/driver/payout");
    expect(payout).toContain("Payout");
    expect(payout).toContain("Use a Stellar app instead");
  });
});
