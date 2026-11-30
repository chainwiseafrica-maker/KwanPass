import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import { DEMO_CARD_KEY } from "../demo-card";
import { ONBOARDING_KEY } from "../onboarding";
import { FaresOverlay } from "./Fares";
import { HowItWorksOverlay } from "./HowItWorks";
import { LandingPage } from "./Landing";
import { publishedFares } from "../fare-table";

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
  it("is one locked hero with a how-it-works control, not an on-page band", () => {
    const page = html();
    expect(page).toContain("landing-stage");
    expect(page).toContain("hero-brand");
    expect(page).toContain("Accra transit, on Stellar");
    expect(page).toContain("Get your card");
    expect(page).toContain('data-testid="cta-how"');
    expect(page).toContain("How it works");
    expect(page).toContain("Drive a taxi");
    expect(page).toContain("pass-fan");
    expect(page).toContain("Ama Mensah");
    expect(page).not.toContain("how-steps");
    expect(page).not.toContain("how-overlay");
    expect(page).not.toContain("path-card");
    expect(page).not.toContain("FAQ");
    // Eyebrow leads; brand is not crushed into the line below.
    expect(page.indexOf("Accra transit, on Stellar")).toBeLessThan(page.indexOf("hero-brand"));
  });

  it("renders the how-it-works overlay as a carousel dialog when open", () => {
    const closed = renderToStaticMarkup(
      <MemoryRouter>
        <HowItWorksOverlay open={false} onClose={() => undefined} startHref="/start?role=rider" />
      </MemoryRouter>,
    );
    expect(closed).toBe("");
    const open = renderToStaticMarkup(
      <MemoryRouter>
        <HowItWorksOverlay open onClose={() => undefined} startHref="/start?role=rider" />
      </MemoryRouter>,
    );
    expect(open).toContain('data-testid="how-overlay"');
    expect(open).toContain('role="dialog"');
    expect(open).toContain("Get a card");
    expect(open).toContain("Next");
    expect(open).toContain("how-slide");
    expect(open).toContain("Stellar Expert");
  });

  it("opens fares from the query as a compact overlay, not a page", () => {
    const closed = html();
    expect(closed).not.toContain("fares-overlay");
    const open = renderToStaticMarkup(
      <MemoryRouter initialEntries={["/?fares=1"]}>
        <LandingPage />
      </MemoryRouter>,
    );
    expect(open).toContain('data-testid="fares-overlay"');
    expect(open).toContain("What a ride costs");
    const board = renderToStaticMarkup(
      <FaresOverlay open onClose={() => undefined} view={{ status: "ready", table: publishedFares() }} />,
    );
    expect(board).toContain('data-testid="fare-board"');
    expect(board).toContain("fare-board-compact");
    expect(board).not.toContain("phone-column");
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
