import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/** Scan card QR must never bubble to the app ErrorBoundary. */
describe("scanner soft failure", () => {
  const src = readFileSync(resolve(process.cwd(), "src/pages/Scanner.tsx"), "utf8");

  it("wraps the whole scanner in an error boundary and keeps a typed-number fallback message", () => {
    expect(src).toContain("class ScannerBoundary");
    expect(src).toContain("getDerivedStateFromError");
    expect(src).toContain("No camera found, or permission was denied. Type the card number instead.");
    expect(src).toContain("navigator.mediaDevices?.getUserMedia");
    expect(src).toMatch(/onClick=\{\(\) => \{[\s\S]*getUserMedia/);
  });
});
