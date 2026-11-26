import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TransitCollage } from "./photos";

describe("TransitCollage", () => {
  it("labels the three Accra modes and keeps the bus eager", () => {
    const html = renderToStaticMarkup(<TransitCollage />);
    expect(html).toContain("Bus 5 KGHS");
    expect(html).toContain("Train 8 KGHS");
    expect(html).toContain("Taxi metered");
    expect(html).toContain("Aayalolo bus");
    expect(html).toContain("Accra station");
    expect(html).toContain("yellow-corner taxi");
    expect(html.toLowerCase()).toContain("fetchpriority=\"high\"");
    expect(html.match(/loading="lazy"/g)).toHaveLength(2);
    expect(html).toContain("bus-1280.webp 1280w");
  });
});