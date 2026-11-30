import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { DriverPage } from "./Driver";
import { ValidatorPage } from "./Validator";

function html(node: ReactNode, path: string) {
  return renderToStaticMarkup(<MemoryRouter initialEntries={[path]}>{node}</MemoryRouter>);
}

describe("phone jobs", () => {
  it("puts the card field before Charge and keeps enrolment off the tap screen", () => {
    const page = html(<ValidatorPage />, "/validator");
    expect(page.indexOf("card-manual")).toBeLessThan(page.indexOf("tap-submit"));
    expect(page).toContain("data-testid=\"tap-submit\"");
    expect(page).toContain("enrol-slot");
    expect(page).not.toContain("demo");
    expect(page).not.toContain("Set up this phone");
    const setup = html(<ValidatorPage />, "/validator/setup");
    expect(setup).toContain("Set up this phone");
    expect(setup).not.toContain("Charge tap");
  });

  it("gates the meter on sign-in and keeps the preset trip off the page", () => {
    const page = html(<DriverPage />, "/driver");
    expect(page).toContain("Driver sign-in");
    expect(page).not.toContain("3.2 km");
    expect(page).not.toContain("demo");
    expect(page).not.toContain("Use a Stellar wallet instead");
    const payout = html(<DriverPage />, "/driver/payout");
    expect(payout).toContain("Payout");
    expect(payout).toContain("Use a Stellar wallet instead");
  });
});
