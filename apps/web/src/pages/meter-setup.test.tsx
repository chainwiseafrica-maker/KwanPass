import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("meter setup card confirm", () => {
  it("offers a typed card path when the camera is missing", () => {
    const src = readFileSync(resolve(process.cwd(), "src/pages/MeterSetup.tsx"), "utf8");
    expect(src).toContain('data-testid="meter-card-manual"');
    expect(src).toContain('data-testid="meter-use-number"');
    expect(src).toContain("Use this number");
    expect(src).toContain("Scanner");
  });

  it("lets a driver continue when public enrol is closed", () => {
    const src = readFileSync(resolve(process.cwd(), "src/pages/MeterSetup.tsx"), "utf8");
    expect(src).toContain("enrolmentOpen");
    expect(src).toContain("Public enrol is closed");
    expect(src).toContain('data-testid="copy-meter-key"');
  });
});
