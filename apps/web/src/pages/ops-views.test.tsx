import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { OpsPage, TodayEmpty, revenueCopy } from "./Ops";
import { SettlementBoard } from "./SettlementSplit";

function page(path: string) {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[path]}>
      <OpsPage />
    </MemoryRouter>,
  );
}

describe("operator pages", () => {
  it("keeps admin edits off Today", () => {
    const html = page("/ops");
    expect(html).toContain("Revenue today");
    expect(html).toContain("Last 7 days");
    expect(revenueCopy.note).not.toMatch(/contract/i);
    const quiet = renderToStaticMarkup(
      <MemoryRouter>
        <TodayEmpty />
      </MemoryRouter>,
    );
    expect(quiet).toContain("When a bus, train, or taxi is charged, it shows up here.");
    expect(quiet).toContain('href="/ops/cards"');
    expect(quiet).not.toMatch(/GHS \d/);
    expect(html).not.toContain("Admin settings");
    expect(html).not.toContain("FARE_ENGINE=");
    expect(html).not.toContain("worked example");
    expect(html).not.toContain("<details");
  });

  it("puts the split and the pending table on Settlement, once", () => {
    const html = page("/ops/settlement");
    expect(html).toContain("Pending settlement");
    expect(html.match(/<h2>Pending settlement<\/h2>/g)?.length).toBe(1);
    expect(html).not.toContain("worked example");
    expect(html).not.toContain("Revenue today");
  });

  it("says there are no fares instead of a canned hash", () => {
    const html = renderToStaticMarkup(<SettlementBoard feed={[]} />);
    expect(html).toContain("No fares yet today.");
    expect(html).toContain("The split appears after the first bus, train, or taxi charge.");
    expect(html).not.toContain("worked example");
    expect(html).not.toContain("96dcc874");
  });

  it("prints split totals that sum to the fares for a bus tap", () => {
    const html = renderToStaticMarkup(
      <SettlementBoard
        feed={[
          {
            name: "tap",
            amount: 50_000_000n,
            mode: 1,
            discounted: false,
            card: 7_000_001n,
            txHash: "a".repeat(64),
            at: new Date().toISOString(),
            kind: "tap",
          } as never,
        ]}
      />,
    );
    expect(html).toContain('data-testid="split-totals"');
    expect(html).toContain("GHS 4.88");
    expect(html).toContain("GHS 0.05");
    expect(html).toContain("GHS 0.07");
  });

  it("keeps contract links on System", () => {
    const html = page("/ops/system");
    expect(html).toContain("Admin only.");
    expect(html).toContain(">Testnet<");
    expect(html).not.toContain("Revenue today");
    expect(html).not.toContain("FARE_ENGINE=");
  });
});
