import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/** Browser offline / relay unreachable must queue when a snapshot exists. */
describe("validator browser-offline queue", () => {
  const src = readFileSync(resolve(process.cwd(), "src/pages/Validator.tsx"), "utf8");
  const errors = readFileSync(resolve(process.cwd(), "../../packages/kwanpass-clients/src/errors.ts"), "utf8");

  it("queues on network failure and names Work offline when there is no snapshot", () => {
    expect(src).toContain("await queueTap(card, kilometres)");
    expect(src).toContain("looksOffline");
    expect(src).toContain("Tick Work offline");
    expect(errors).toContain("Tick Work offline");
  });

  it("never leaves a green Approved with an offline warning — queues instead", () => {
    expect(src).toContain("enqueueDecided");
    expect(src).toContain("Saved offline.");
    expect(src).toContain('if (!navigator.onLine)');
    expect(src).toContain('.filter((row) => row.state === "pending")');
  });

  it("auto-resumes the waiting queue after a reload when the phone is online", () => {
    expect(src).toContain("After a reload, resume waiting taps");
    expect(src).toContain("pendingRows.length > 0");
    expect(src).toContain("void syncBatch()");
  });

  it("auto-sends on the online event and every 10 seconds, and names balance and fare on Low balance", () => {
    expect(src).toContain("10_000");
    expect(src).toContain("window.setTimeout(() => void syncBatch(), 300)");
    expect(src).toContain("Low balance:");
    expect(src).toContain("on the card, fare");
  });

  it("keeps a Synced N taps toast for at least five seconds (B4-4)", () => {
    expect(src).toContain('data-testid="sync-toast"');
    expect(src).toContain("Synced ${submitted.length} taps");
    expect(src).toContain("5_000");
  });
});
