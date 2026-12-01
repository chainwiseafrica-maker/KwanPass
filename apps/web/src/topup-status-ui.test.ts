import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/** KP-002: card page must never paint success and failure for the same top-up. */
describe("card top-up status banners", () => {
  it("clears the ok line when a top-up fails and does not claim payment received early", () => {
    const src = readFileSync(resolve(process.cwd(), "src/pages/Commuter.tsx"), "utf8");
    expect(src).toContain("message && !bad");
    expect(src).toContain("setMessage(null)");
    expect(src).not.toContain("Payment received. The anchor is sending KGHS");
    expect(src).not.toContain("Payment received. Waiting for the watcher");
  });

  it("keeps one wait panel instead of stacking PendingTx and WakeNotice", () => {
    const src = readFileSync(resolve(process.cwd(), "src/pages/Commuter.tsx"), "utf8");
    expect(src).toContain('title={topup.stage === "crediting" ? "Waiting for card credit" : "Waiting for payment"}');
    expect(src).toContain("wakeMessage.crediting");
    expect(src).toContain("wakeMessage.payment");
    expect(src).toContain("{!pending ? <TestPaymentNote /> : null}");
    expect(src).not.toContain('<WakeNotice show={paymentSlow}');
  });
});
