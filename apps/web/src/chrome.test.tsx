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
    expect(staff).toContain('href="/driver"');
    expect(staff).toContain('href="/ops"');
    expect(staff).toContain("Validate");
    expect(staff).toContain("Drive");
    expect(staff).toContain("Operate");
    expect(staff).toContain(">Testnet<");
    const home = html("/");
    expect(home).toContain('href="/?menu=1"');
    expect(home).toContain('href="/start?role=rider"');
    expect(home).toContain("Get your card");
    expect(home).toContain("pass-fan");
    expect(home).not.toContain("path-card");
    expect(home).not.toContain("Choose a role");
    expect(home).not.toContain("work-line");
    expect(home).not.toContain("Drive a taxi");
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
    expect(menu).toContain("Operate");
    expect(menu).toContain("Fares");
    const driverSetup = html("/start?role=driver");
    const driverHeader = driverSetup.slice(driverSetup.indexOf("<header"), driverSetup.indexOf("</header>") + "</header>".length);
    expect(driverHeader).toContain('href="/"');
    expect(driverHeader).not.toContain("Get your card");
    const card = html("/card");
    expect(card).toContain('class="brand"');
    expect(card.slice(card.indexOf('class="brand"'), card.indexOf('class="brand"') + 80)).toContain('href="/"');
  });

  it("keeps a staff control in the validator header", () => {
    const page = html("/validator");
    expect(page).toContain('class="staff-back"');
    expect(page).toContain('href="/staff"');
    expect(page).not.toContain('class="text-link"');
  });
});
