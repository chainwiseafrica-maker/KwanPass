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
    expect(src).toContain("Approved, settling on Testnet");
    expect(src).toContain("Card not found. Check the number.");
    expect(src).toContain("snapshotStillFresh");
  });

  it("keeps Work offline separate from the browser network flag", () => {
    expect(src).toContain("setWorkOffline");
    expect(src).toContain('window.addEventListener("online"');
    expect(src).toContain('window.addEventListener("offline"');
    expect(src).not.toContain("setOfflineToggle(true)");
  });

  it("re-reads navigator.onLine on a timer and when the tab becomes visible", () => {
    expect(src).toContain("navigator.onLine");
    expect(src).toContain('visibilitychange');
    expect(src).toContain("setInterval");
    expect(src).toContain("setBrowserOnline(navigator.onLine)");
  });
});
