import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TransitCollage } from "./photos";

describe("TransitCollage", () => {
  it("shows a whole bus, train, and taxi with their fares", () => {
    const html = renderToStaticMarkup(<TransitCollage />);
    expect(html).toContain("Bus");
    expect(html).toContain("5 KGHS");
    expect(html).toContain("Train");
    expect(html).toContain("8 KGHS");
    expect(html).toContain("Taxi");
    expect(html).toContain("Metered");
    expect(html).toContain('aria-label="Aayalolo bus"');
    expect(html).toContain('aria-label="Passenger train"');
    expect(html).toContain('aria-label="Metered taxi"');
    expect(html).not.toContain(".webp");
  });
});
