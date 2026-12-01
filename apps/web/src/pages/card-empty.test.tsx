import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import { CommuterPage } from "./Commuter";

beforeEach(() => {
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: () => null,
    setItem: () => undefined,
    removeItem: () => undefined,
  };
});

function page(path: string) {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[path]}>
      <CommuterPage />
    </MemoryRouter>,
  );
}

describe("empty card", () => {
  it("says there is no card and does not pretend the network is waking", () => {
    const html = page("/card");
    expect(html).toContain("No card yet");
    expect(html).toContain("Balance appears after you add money");
    expect(html).toContain("Balance, top-up, and tap");
    expect(html).toContain('href="/start"');
    expect(html).toContain("Get your card");
    expect(html).not.toMatch(/GHS \d/);
    expect(html).not.toContain("Waking the network");
    expect(html).not.toContain("Use another card");
    expect(html).not.toContain("Loading trips");
  });

  it("with a card but no passkey, points to Wallet to link ownership", () => {
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: (key: string) => (key.includes("demo-card") || key.includes("kwanpass-demo-card") ? "7092083" : null),
      setItem: () => undefined,
      removeItem: () => undefined,
    };
    const html = page("/card");
    expect(html).toContain("Link a passkey");
    expect(html).toContain('href="/wallet"');
    expect(html).toMatch(/freeze|recover/i);
  });

  it("shows an empty trips sentence instead of a skeleton", () => {
    const html = page("/card/trips");
    expect(html).toContain("No card yet");
    expect(html).toContain("Get a card, then rides from the last 7 days show up here.");
    expect(html).not.toContain("Waking the network");
    expect(html).not.toContain('aria-busy="true"');
  });
});
