import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { App } from "./App";
import { chromeFor } from "./chrome";

function html(path: string) {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

describe("role chrome", () => {
  it("keeps staff jobs off the rider bar", () => {
    expect(chromeFor("/card")).toBe("rider");
    expect(chromeFor("/commuter")).toBe("rider");
    expect(chromeFor("/card/trips")).toBe("rider");
    expect(chromeFor("/wallet")).toBe("rider");
    const rider = html("/card");
    expect(rider).toContain("Card");
    expect(rider).toContain("Trips");
    expect(rider).toContain("Wallet");
    expect(rider).not.toContain("Validate");
    expect(rider).not.toContain("Drive");
    expect(rider).not.toContain(">Operate<");
    expect(rider).toContain('href="/card/trips"');
    expect(rider).not.toContain('href="/validator"');
  });

  it("opens validator, driver, and operator only from the staff door", () => {
    expect(chromeFor("/staff")).toBe("public");
    const staff = html("/staff");
    expect(staff).toContain('href="/validator"');
    expect(staff).toContain('href="/driver/meter"');
    expect(staff).toContain('href="/ops"');
    expect(staff).toContain("Validate");
    expect(staff).toContain("Drive");
    expect(staff).toContain("Ops desk");
    expect(staff).toContain(">Testnet<");
    expect(staff).not.toContain("footer-groups");
    expect(staff).toContain('data-testid="env-pill"');
    const home = html("/");
    expect(home).toContain('href="/?menu=1"');
    expect(home).toContain('href="/start?role=rider"');
    expect(home).toContain("Get your card");
    expect(home).toContain("pass-fan");
    expect(home).not.toContain("path-card");
    expect(home).not.toContain("Choose a role");
    expect(home).not.toContain("work-line");
    expect(home).not.toContain("Drive a taxi");
    expect(home).not.toContain("footer-groups");
    const header = home.slice(home.indexOf("<header"), home.indexOf("</header>") + "</header>".length);
    expect(header).toContain('href="/"');
    expect(header).toContain('href="/?menu=1"');
    expect(header).toContain("Menu");
    expect(header).not.toContain("Get your card");
    expect(header).not.toContain('href="/?fares=1"');
    const menu = html("/?menu=1");
    expect(menu).toContain('data-testid="home-menu"');
    expect(menu).toContain('href="/start?role=driver"');
    expect(menu).toContain('href="/validator"');
    expect(menu).toContain('href="/ops"');
    expect(menu).toContain("Drive a taxi");
    expect(menu).toContain("Charge bus or train");
    expect(menu).toContain("Ops desk");
    expect(menu).toContain("Fares");
    for (const path of ["/start?role=rider", "/start?role=driver", "/staff"]) {
      const page = html(path);
      expect(page, path).not.toContain("footer-groups");
      expect(page, path).not.toContain("I'm a rider");
      expect(page, path).not.toContain(">Riders<");
      expect(page, path).not.toContain("site-footer-quiet");
      expect((page.match(/>Testnet</g) || []).length, path).toBe(1);
      expect(page, path).toContain('data-testid="env-pill"');
      const pageHeader = page.slice(page.indexOf("<header"), page.indexOf("</header>") + "</header>".length);
      expect(pageHeader, path).toContain("Testnet");
      expect(pageHeader, path).not.toContain("Get your card");
      if (path !== "/staff") {
        expect(pageHeader, path).toContain("Menu");
        expect(pageHeader, path).not.toContain("Fares");
        expect(page, path).toContain("surface-dense");
        expect(page, path).not.toContain("No real money moves");
        expect(page, path).not.toContain("No real cedis");
      }
    }
    const card = html("/card");
    expect(card).toContain('class="brand"');
    expect(card.slice(card.indexOf('class="brand"'), card.indexOf('class="brand"') + 80)).toContain('href="/"');
    expect(card).not.toContain("footer-groups");
    expect(card).not.toContain("site-footer-quiet");
  });

  it("keeps a staff control in the validator header", () => {
    const page = html("/validator");
    expect(page).toContain('class="staff-back"');
    expect(page).toContain('href="/staff"');
    expect(page).not.toContain('class="text-link"');
  });
});
