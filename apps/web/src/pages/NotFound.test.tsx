import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { NotFoundPage } from "./NotFound";

describe("unknown routes", () => {
  it("renders an in-app not found page", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <NotFoundPage />
      </MemoryRouter>,
    );
    expect(html).toContain("We could not find that page");
    expect(html).toContain('href="/"');
    expect(html).toContain('href="/card"');
  });
});

