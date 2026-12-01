import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import { App } from "./App";
import { ONBOARDING_KEY } from "./onboarding";
import { contrastRatio, palette } from "./tokens";

const css = readFileSync(new URL("./styles.css", import.meta.url), "utf8");
const store = new Map<string, string>();

beforeEach(() => {
  store.clear();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  };
});

function html(path: string) {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

function primaryButtons(markup: string): string[] {
  return [...markup.matchAll(/class="([^"]*\bbutton\b[^"]*)"/g)]
    .map((match) => match[1]!)
    .filter((name) => !/\b(secondary|danger)\b/.test(name));
}

describe("sunlight type", () => {
  it("keeps body and label text at 14px or larger", () => {
    expect(css).toContain("--text-xs: 0.875rem");
    expect(css).not.toMatch(/font-size:\s*0\.8rem\b/);
    expect(css).not.toMatch(/font-size:\s*0\.8125rem\b/);
  });

  it("keeps secondary text dark on the pale green surfaces", () => {
    expect(palette.muted).toBe("#24382f");
    for (const background of [palette.bg, palette.card, palette.surface, palette.okBg, palette.warnBg]) {
      expect(contrastRatio(palette.muted, background)).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe("buttons and columns", () => {
  it("draws a disabled button as a dashed control", () => {
    expect(css).toMatch(/\.button:disabled\s*\{[^}]*dashed/);
    expect(css).not.toMatch(/\.button:disabled\s*\{[^}]*opacity:\s*0\.55/);
  });

  it("gives the wallet one solid action before a passkey exists", () => {
    const wallet = html("/wallet");
    expect(primaryButtons(wallet)).toHaveLength(1);
    expect(wallet).toMatch(/<a[^>]*href="\/card#top-up"[^>]*secondary|secondary[^>]*href="\/card#top-up"/);
  });

  it("centres the rider pages in one phone-width column", () => {
    expect(css).toContain("--column: 42rem");
    for (const path of ["/start", "/card", "/wallet", "/staff"]) {
      expect(html(path), path).toContain("phone-column");
    }
    expect(css).toContain(".phone-column");
    expect(css).toContain("var(--column)");
  });

  it("fans the home cards at an angle so Platinum sits in front", () => {
    expect(css).toContain(".pass-fan .pass-fan-gold");
    expect(css).toContain("transform: rotate(-8deg)");
    expect(css).toContain("transform: rotate(-4deg)");
    expect(css).toContain(".pass-fan .pass-fan-front");
  });

  it("keeps the home brand readable and the public nav on one row", () => {
    expect(css).toMatch(/\.hero-brand\s*\{[^}]*line-height:\s*1(?:\.\d+)?/);
    expect(css).not.toMatch(/\.site-nav\s*\{[^}]*grid-column:\s*1\s*\/\s*-1/);
    expect(css).toContain(".landing-stage .hero-grid");
    expect(css).toContain("grid-template-rows: auto minmax(0, 1fr)");
  });

  it("keeps rider links out of the staff header and makes the jobs tappable", () => {
    const staff = html("/staff");
    const header = staff.slice(staff.indexOf("<header"), staff.indexOf("</header>") + "</header>".length);
    expect(header).not.toContain('href="/fares"');
    expect(header).not.toContain('href="/start"');
    expect(header).not.toContain("Get your card");
    expect(staff).toContain("staff-job");
    expect(staff.match(/staff-go/g)?.length).toBe(3);
  });

  it("gives the driver a way back and real buttons for the card actions", () => {
    store.set(ONBOARDING_KEY, JSON.stringify({
      role: "driver",
      wallet: "C1",
      driver: { fullName: "Ama Mensah", phone: "0241234567", momo: "0201234567", vehicle: "GR 1234-21", permit: "TP-10482" },
      identitySubmitted: true,
      meterReady: true,
    }));
    const driver = html("/driver");
    expect(driver).toContain('class="staff-back"');
    expect(driver).toContain('href="/staff"');
    expect(driver).toContain("Use my rider card");
    expect(driver).not.toContain('class="text-link"');
    expect(driver).not.toContain('class="link-button"');
  });
});
