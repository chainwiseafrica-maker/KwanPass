import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CountUp } from "./motion";

describe("CountUp", () => {
  it("paints the first ledger balance immediately, not 0.00", () => {
    const html = renderToStaticMarkup(<CountUp value={200_000_000n} />);
    expect(html).toContain("20.00");
    expect(html).toContain('data-value="20.00"');
    expect(html).toMatch(/>20\.00</);
    expect(html).not.toMatch(/>0\.00</);
  });
});
