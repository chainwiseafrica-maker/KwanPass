import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { publishedFares } from "../fare-table";
import { FaresOverlay, FaresPage } from "./Fares";

describe("Fares overlay", () => {
  it("renders nothing when closed", () => {
    expect(renderToStaticMarkup(
      <FaresOverlay open={false} onClose={() => undefined} view={{ status: "loading" }} />,
    )).toBe("");
  });

  it("keeps the fare grid in place while the contracts are read", () => {
    const html = renderToStaticMarkup(
      <FaresOverlay open onClose={() => undefined} view={{ status: "loading" }} />,
    );
    expect(html).toContain('data-testid="fares-overlay"');
    expect(html).toContain('role="dialog"');
    expect(html).toContain('role="status"');
    expect(html).toContain("Checking today’s fares…");
    expect(html).toContain('data-source="published"');
    expect(html).toContain("GHS 5.00");
    expect(html).not.toContain("fare contracts");
  });

  it("shows the published fares when the read fails", () => {
    const html = renderToStaticMarkup(
      <FaresOverlay
        open
        onClose={() => undefined}
        view={{ status: "error", message: "The fares for today did not load." }}
      />,
    );
    expect(html).toContain("Showing published fares.");
    expect(html).toContain('data-source="published"');
    expect(html).toContain("GHS 5.00");
    expect(html).toContain("After a bus");
  });

  it("renders a live table without a sample balance", () => {
    const table = { ...publishedFares(), source: "network" as const, bus: 60_000_000n };
    const html = renderToStaticMarkup(
      <FaresOverlay open onClose={() => undefined} view={{ status: "ready", table }} />,
    );
    expect(html).toContain('data-source="network"');
    expect(html).toContain("GHS 6.00");
    expect(html).toContain("Today’s fares");
    expect(html).toContain('data-testid="transfer-example"');
    expect(html).toContain('data-apart="14.00"');
    expect(html).toContain('data-together="10.00"');
    expect(html).toContain('data-testid="daily-cap"');
    expect(html).not.toContain("Read from the fare");
    expect(html).not.toContain(["42", "50"].join("."));
    expect(html).not.toContain(["Sample", "card"].join(" "));
  });

  it("sends the old /fares path to the home overlay", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={["/fares"]}>
        <FaresPage />
      </MemoryRouter>,
    );
    expect(html).toBe("");
  });

  it("keeps the compact board as one column so desktop fare-board media queries cannot crush rows", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const css = readFileSync(resolve(import.meta.dirname, "../styles.css"), "utf8");
    expect(css).toMatch(/\.fares-overlay \.fare-board\.fare-board-compact\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/);
    expect(css).toContain(".fare-board { grid-template-columns: repeat(5, minmax(0, 1fr)); }");
  });
});
