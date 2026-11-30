import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import { DEMO_CARD_KEY } from "../demo-card";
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
  it("is a headline, three steps, and one call to action", () => {
    const page = html();
    expect(page).toContain("One card for the bus, the train, and the taxi.");
    expect(page).toContain("How it works");
    expect(page).toContain("how-steps");
    expect(page).toContain("Get a card");
    expect(page).toContain('href="/start"');
    expect(page).toContain("Get your card");
    expect(page).toContain("Ama Mensah");
    expect(page).toContain("86.40");
    expect(page).toContain("Platinum");
    expect(page).toContain("Gold");
    expect(page).toContain("Silver");
    expect(page).toContain("pass-fan");
    expect(page).not.toContain(["42", "50"].join("."));
    expect(page).not.toContain(["Sample", "card"].join(" "));
    expect(page).not.toContain(["Example", "balance"].join(" "));
    expect(page).not.toContain(["demo", "card"].join(" "));
    expect(page).not.toContain("FAQ");
    expect(page).not.toContain("fare-stage");
  });

  it("sends a returning rider to their card", () => {
    localStorage.setItem(DEMO_CARD_KEY, "1001");
    const page = html();
    expect(page).toContain("Open my card");
    expect(page).toContain('href="/card"');
  });
});
