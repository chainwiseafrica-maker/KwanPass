import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { publishedFares } from "../fare-table";
import { FaresPage } from "./Fares";

describe("Fares page", () => {
  it("shows a loading status before the contracts answer", () => {
    const html = renderToStaticMarkup(<FaresPage view={{ status: "loading" }} />);
    expect(html).toContain('role="status"');
    expect(html).toContain("Loading fares");
    expect(html).not.toContain("GHS 5.00");
  });

  it("shows the published fares when the read fails", () => {
    const html = renderToStaticMarkup(<FaresPage view={{ status: "error", message: "The fare contracts did not answer." }} />);
    expect(html).toContain("The fare contracts did not answer.");
    expect(html).toContain("published fares");
    expect(html).toContain('data-source="published"');
    expect(html).toContain("GHS 5.00");
    expect(html).toContain("Train after a bus");
  });

  it("renders a live table without a sample balance", () => {
    const table = { ...publishedFares(), source: "network" as const, bus: 60_000_000n };
    const html = renderToStaticMarkup(<FaresPage view={{ status: "ready", table }} />);
    expect(html).toContain('data-source="network"');
    expect(html).toContain("GHS 6.00");
    expect(html).toContain("Read from the fare and taxi contracts.");
    expect(html).not.toContain("42.50");
    expect(html).not.toContain("Sample");
  });
});