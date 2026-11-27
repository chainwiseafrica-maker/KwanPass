import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { LandingPage } from "./Landing";

describe("Landing hero", () => {
  it("is copy and a button, with no vehicle art", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>,
    );
    expect(html).toContain("One card for the ride");
    expect(html).toContain("Bus, train, and taxi on a single balance.");
    expect(html).toContain("Open your card");
    expect(html).toContain('href="/commuter"');
    expect(html).not.toContain("fare-stage");
    expect(html).not.toContain("fare-pass");
    expect(html).not.toContain('aria-label="Aayalolo bus"');
    expect(html).not.toContain('aria-label="Passenger train"');
    expect(html).not.toContain('aria-label="Metered taxi"');
    expect(html).not.toContain(".webp");
  });
});
