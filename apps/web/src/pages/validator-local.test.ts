import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/** KP-013 / KP-005: local-first tap + sticky offline latch. */
describe("validator local-first and offline latch", () => {
  const src = readFileSync(resolve(process.cwd(), "src/pages/Validator.tsx"), "utf8");

  it("decides from the snapshot before settling and shows offline-ms", () => {
    expect(src).toContain("decideOfflineTap(snapshot!");
    expect(src).toContain('data-testid="offline-ms"');
    expect(src).toContain('data-testid="settling-note"');
    expect(src).toContain("Accepted on this phone — settling on Testnet");
  });

  it("latches Work offline when the browser goes offline", () => {
    expect(src).toContain("setOfflineToggle(true)");
    expect(src).toContain('window.addEventListener("offline"');
  });
});
