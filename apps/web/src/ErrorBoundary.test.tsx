import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ErrorBoundary } from "./ErrorBoundary";
import { wholeInput } from "./pages/Driver";

describe("error boundary and driver inputs", () => {
  it("renders a reload card (not a blank page) once a child has failed", () => {
    expect(ErrorBoundary.getDerivedStateFromError()).toEqual({ failed: true });
    const boundary = new ErrorBoundary({ children: null });
    boundary.state = { failed: true };
    const html = renderToStaticMarkup(boundary.render() as never);
    expect(html).toContain("Something went wrong on this page");
    expect(html).toContain("Reload");
  });
  it("turns typed distance and wait into safe whole numbers", () => {
    expect(wholeInput("3.5", 200_000)).toBe(3);
    expect(wholeInput("-60", 200_000)).toBe(0);
    expect(wholeInput("abc", 200_000)).toBe(0);
    expect(wholeInput("", 7_200)).toBe(0);
    expect(wholeInput("99999999999", 7_200)).toBe(7_200);
    expect(wholeInput("1e3", 200_000)).toBe(1000);
  });
});
