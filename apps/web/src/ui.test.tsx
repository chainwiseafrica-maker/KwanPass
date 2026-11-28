import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { SheetFrame, WakeNotice, wakeMessage } from "./feedback";
import { TabBar } from "./nav";
import { palette, contrastRatio } from "./tokens";
import { CapMeter } from "./ui";

const css = readFileSync(new URL("./styles.css", import.meta.url), "utf8");

describe("design tokens", () => {
  it("keeps text on surfaces at WCAG AA", () => {
    const pairs: Array<[string, string]> = [
      [palette.ink, palette.bg],
      [palette.muted, palette.bg],
      [palette.muted, palette.card],
      [palette.gold, palette.bg],
      [palette.link, palette.bg],
      [palette.buttonInk, palette.button],
      [palette.dangerInk, palette.danger],
      [palette.pass, palette.passBg],
      [palette.okInk, palette.okBg],
      [palette.badInk, palette.badBg],
      [palette.warnInk, palette.warnBg],
      [palette.ink, palette.surface],
      [palette.kente, palette.passBg],
      [palette.ink, palette.kente],
    ];
    for (const [foreground, background] of pairs) {
      expect(contrastRatio(foreground, background)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("publishes the same colors, a 48px target, and reduced motion", () => {
    for (const hex of Object.values(palette)) {
      expect(css.toLowerCase()).toContain(hex.toLowerCase());
    }
    expect(css).toContain("--tap: 48px");
    expect(css).toContain("prefers-reduced-motion");
    expect(css).toContain(".tabbar");
    expect(css).toContain(":focus-visible");
  });
});

describe("CapMeter", () => {
  it("shows the amount left and a progress bar", () => {
    const html = renderToStaticMarkup(<CapMeter spent={90_000_000n} cap={200_000_000n} />);
    expect(html).toContain('data-testid="cap-progress"');
    expect(html).toContain('role="progressbar"');
    expect(html).toContain("11.00 left");
    expect(html).toContain('aria-valuenow="45"');
    expect(html).toContain("A taxi is charged in full");
  });

  it("shows a skeleton while the cap is loading", () => {
    const html = renderToStaticMarkup(<CapMeter spent={null} cap={200_000_000n} />);
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain("skeleton");
  });
});

describe("TabBar", () => {
  it("marks the current role and offers a 4-item primary nav", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={["/validator"]}>
        <TabBar />
      </MemoryRouter>,
    );
    expect(html).toContain('aria-label="Primary"');
    expect(html).toContain("Ride");
    expect(html).toContain("Validate");
    expect(html).toContain("Drive");
    expect(html).toContain("Operate");
    expect(html).toContain('href="/validator"');
    expect(html).toContain('aria-current="page"');
  });
});

describe("feedback", () => {
  it("stays quiet until a wait is long enough to mention", () => {
    expect(renderToStaticMarkup(<WakeNotice show={false} />)).toBe("");
  });

  it("explains a cold Testnet start", () => {
    const html = renderToStaticMarkup(<WakeNotice show kind="ledger" />);
    expect(html).toContain('data-testid="wake-notice"');
    expect(html).toContain(wakeMessage.ledger);
    expect(html).toContain('role="status"');
  });

  it("presents a result as a dialog and keeps it on the page once dismissed", () => {
    const open = renderToStaticMarkup(
      <SheetFrame open onClose={() => undefined} labelledBy="receipt-title">
        <h2 id="receipt-title">Fare charged</h2>
      </SheetFrame>,
    );
    expect(open).toContain('role="dialog"');
    expect(open).toContain("Fare charged");
    expect(open).toContain("Done");
    expect(open).toContain('aria-label="Dismiss"');

    const closed = renderToStaticMarkup(
      <SheetFrame open={false} onClose={() => undefined} labelledBy="receipt-title">
        <h2 id="receipt-title">Fare charged</h2>
      </SheetFrame>,
    );
    expect(closed).toContain("Fare charged");
    expect(closed).not.toContain('role="dialog"');
  });
});
