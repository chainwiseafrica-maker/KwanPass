import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import { App } from "./App";
import { publishedFares } from "./fare-table";
import { HOW_STEPS, HowItWorksOverlay } from "./pages/HowItWorks";
import { FaresOverlay } from "./pages/Fares";
import { LandingPage } from "./pages/Landing";

beforeEach(() => {
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: () => null,
    setItem: () => undefined,
    removeItem: () => undefined,
  };
});

function html(path: string) {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

describe("plain fare copy", () => {
  it("computes the bus-then-train example from the published fares", () => {
    const table = publishedFares();
    const markup = renderToStaticMarkup(
      <FaresOverlay open onClose={() => undefined} view={{ status: "ready", table }} />,
    );
    expect(markup).toContain('data-apart="13.00"');
    expect(markup).toContain('data-together="9.00"');
    expect(markup).toContain("GHS 13.00");
    expect(markup).toContain("GHS 9.00");
    expect(markup).toContain('data-testid="daily-cap"');
    expect(markup).toContain("GHS 20.00");
    expect(markup).not.toMatch(/relay pays|device key|outbox|sponsored/i);
  });
});

describe("wallet, card, and passkey stay distinct", () => {
  it("explains the three words and drops relay jargon", () => {
    const wallet = html("/wallet");
    expect(wallet).toContain("Signs you in and owns the card");
    expect(wallet).toContain("Not for tapping or top-up");
    expect(wallet).toContain("Get your card");
    expect(wallet).not.toMatch(/sponsors|relay pays|device key|\boutbox\b/i);
  });

  it("says the card is for balance and tap, and points an unbound card at the passkey", () => {
    const card = html("/card");
    expect(card).toContain("Balance, top-up, and tap");
    expect(card).toContain("Owned by your passkey once linked");
  });

  it("does not send riders through an anchor", () => {
    const home = renderToStaticMarkup(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>,
    );
    const how = renderToStaticMarkup(
      <MemoryRouter>
        <HowItWorksOverlay open onClose={() => undefined} startHref="/start?role=rider" />
      </MemoryRouter>,
    );
    expect(HOW_STEPS[1][2]).toContain("The money lands on your card.");
    expect(how).toContain("Get a card");
    expect(home).not.toMatch(/\banchor\b/i);
    expect(how).not.toMatch(/\banchor\b/i);
  });
});
