import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { TransferCallout } from "./Commuter";
import { NotFoundPage } from "./NotFound";

describe("unknown routes", () => {
  it("renders an in-app not found page", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <NotFoundPage />
      </MemoryRouter>,
    );
    expect(html).toContain("Page not found");
    expect(html).toContain('href="/"');
  });
});

describe("transfer callout", () => {
  it("names the contract discount and the taxi exemption", () => {
    const html = renderToStaticMarkup(<TransferCallout saved={null} />);
    expect(html).toContain("Transfer discount applied by the contract");
    expect(html).toContain("taxi is charged in full");
  });
});
