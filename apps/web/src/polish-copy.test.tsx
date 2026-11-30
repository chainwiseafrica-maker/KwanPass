import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import { App } from "./App";
import { publishedFares } from "./fare-table";
import { LandingPage } from "./pages/Landing";
import { FaresPage } from "./pages/Fares";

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
    const html = renderToStaticMarkup(<FaresPage view={{ status: "ready", table }} />);
    expect(html).toContain('data-apart="13.00"');
    expect(html).toContain('data-together="9.00"');
    expect(html).toContain("GHS 13.00");
    expect(html).toContain("GHS 9.00");
    expect(html).toContain('data-testid="daily-cap"');
    expect(html).toContain("GHS 20.00");
    expect(html).not.toMatch(/relay pays|device key|outbox|sponsored/i);
  });
});

describe("wallet, card, and passkey stay distinct", () => {
  it("explains the three words and drops relay jargon", () => {
    const wallet = html("/wallet");
    expect(wallet).toContain("A passkey signs you in.");
    expect(wallet).toContain("The wallet owns the card.");
    expect(wallet).toContain("The card is what you tap.");
    expect(wallet).not.toMatch(/sponsors|relay pays|device key|\boutbox\b/i);
  });

  it("does not send riders through an anchor", () => {
    const home = renderToStaticMarkup(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>,
    );
    expect(home).toContain("The money lands on your card.");
    expect(home).not.toMatch(/\banchor\b/i);
  });
});
