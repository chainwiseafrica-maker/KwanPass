import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import { DEMO_CARD_KEY } from "../demo-card";
import { ONBOARDING_KEY } from "../onboarding";
import { LandingPage } from "./Landing";

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  };
});

function html() {
  return renderToStaticMarkup(
    <MemoryRouter>
      <LandingPage />
    </MemoryRouter>,
  );
}

describe("Landing", () => {
  it("is a card hero, one rider CTA, and quiet work links", () => {
    const page = html();
    expect(page).toContain("hero-brand");
    expect(page).toContain("KwanPass");
    expect(page).toContain("Accra transit, on Stellar");
    expect(page).toContain("One card for the bus, the train, and the taxi.");
    expect(page).toContain("Get your card");
    expect(page).toContain('href="/start?role=rider"');
    expect(page).toContain("Drive a taxi");
    expect(page).toContain('href="/start?role=driver"');
    expect(page).toContain("Charge bus or train");
    expect(page).toContain('href="/validator"');
    expect(page).toContain("Operate");
    expect(page).toContain('href="/ops"');
    expect(page).toContain("pass-fan");
    expect(page).toContain("Ama Mensah");
    expect(page).toContain("86.40");
    expect(page).toContain("Platinum");
    expect(page).toContain("Gold");
    expect(page).toContain("Silver");
    expect(page).toContain("How it works");
    expect(page).not.toContain("I'm a rider");
    expect(page).not.toContain("I'm a driver");
    expect(page).not.toContain("path-card");
    expect(page).not.toContain("Choose this phone");
    expect(page).not.toContain("tier-fan");
    expect(page).not.toContain("FAQ");
  });

  it("sends a returning rider to their card", () => {
    localStorage.setItem(DEMO_CARD_KEY, "1001");
    const page = html();
    expect(page).toContain("Open my card");
    expect(page).toContain('href="/card"');
  });

  it("sends a driver who finished setup to the meter", () => {
    localStorage.setItem(ONBOARDING_KEY, JSON.stringify({
      role: "driver",
      wallet: "C1",
      driver: { fullName: "Ama Mensah", phone: "0241234567", momo: "0201234567", vehicle: "GR 1234-21", permit: "TP-10482" },
      identitySubmitted: true,
      meterReady: true,
    }));
    localStorage.setItem(DEMO_CARD_KEY, "1001");
    const page = html();
    expect(page).toContain("Open the meter");
    expect(page).toContain('href="/driver"');
  });
});
