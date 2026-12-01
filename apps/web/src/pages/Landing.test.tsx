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
  it("offers a rider path, a driver path, and the tier colours", () => {
    const page = html();
    expect(page).toContain("One card for the bus, the train, and the taxi.");
    expect(page).toContain("How it works");
    expect(page).toContain("how-steps");
    expect(page).toContain("Get a card");
    expect(page).toContain("Start as a rider");
    expect(page).toContain("Start as a driver");
    expect(page).toContain("ready to tap");
    expect(page).toContain("finish at the meter");
    expect(page).toContain('href="/start?role=rider"');
    expect(page).toContain('href="/start?role=driver"');
    expect(page).toContain('href="/validator"');
    expect(page).toContain('href="/driver"');
    expect(page).toContain('href="/ops"');
    expect(page).toContain("Validate");
    expect(page).toContain("Platinum");
    expect(page).toContain("Gold");
    expect(page).toContain("Silver");
    expect(page).toContain("tier-fan");
    expect(page).not.toContain("Ama Mensah");
    expect(page).not.toContain("Abena Owusu");
    expect(page).not.toContain("Kojo Ansah");
    expect(page).not.toContain("86.40");
    expect(page).not.toContain(["42", "50"].join("."));
    expect(page).not.toContain(["Sample", "card"].join(" "));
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
