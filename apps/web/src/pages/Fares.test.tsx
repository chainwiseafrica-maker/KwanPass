import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { publishedFares } from "../fare-table";
import { FaresPage } from "./Fares";

describe("Fares page", () => {
  it("keeps the fare grid in place while the contracts are read", () => {
    const html = renderToStaticMarkup(<FaresPage view={{ status: "loading" }} />);
    expect(html).toContain('role="status"');
    expect(html).toContain("Checking the fares for today.");
    expect(html).toContain('data-source="published"');
    expect(html).toContain("GHS 5.00");
    expect(html).not.toContain("fare contracts");
  });

  it("shows the published fares when the read fails", () => {
    const html = renderToStaticMarkup(<FaresPage view={{ status: "error", message: "The fares for today did not load." }} />);
    expect(html).toContain("The fares for today did not load.");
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
    expect(html).toContain("These are the fares for today.");
    expect(html).toContain('data-testid="transfer-example"');
    expect(html).toContain('data-apart="14.00"');
    expect(html).toContain('data-together="10.00"');
    expect(html).toContain('data-testid="daily-cap"');
    expect(html).not.toContain("Read from the fare");
    expect(html).not.toContain(["42", "50"].join("."));
    expect(html).not.toContain(["Sample", "card"].join(" "));
  });
});