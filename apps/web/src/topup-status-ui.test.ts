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
    expect(src).toContain("showTopUpWait");
    expect(src).toContain("{!blocked && !showTopUpWait && !topup.error ? <TestPaymentNote /> : null}");
    expect(src).not.toContain('<WakeNotice show={paymentSlow}');
  });

  it("surfaces a refused top-up with Try again instead of hanging on Waiting", () => {
    const card = readFileSync(resolve(process.cwd(), "src/pages/Commuter.tsx"), "utf8");
    const hook = readFileSync(resolve(process.cwd(), "src/useTopUp.ts"), "utf8");
    const pageJs = readFileSync(resolve(process.cwd(), "../../services/anchor/src/page-script.ts"), "utf8");
    expect(pageJs).toContain('state:"failed"');
    expect(hook).toContain("kwanpass:sep24");
    expect(hook).toMatch(/data\.state\s*===\s*"failed"/);
    expect(card).toContain('data-testid="topup-retry"');
    expect(card).toContain("topup.error");
    expect(card).toMatch(/\{showTopUpWait \? \([\s\S]*topup-dismiss/);
    expect(card).not.toContain("{pending && paymentSlow ? (");
  });

  it("shows Frozen on the card face when the card is blocked", () => {
    const src = readFileSync(resolve(process.cwd(), "src/pages/Commuter.tsx"), "utf8");
    expect(src).toContain("card_blocked");
    expect(src).toContain('blocked ? "Frozen" : "Ready to tap"');
  });

  it("hides the low-balance banner while the card is frozen and keeps the chosen top-up amount", () => {
    const src = readFileSync(resolve(process.cwd(), "src/pages/Commuter.tsx"), "utf8");
    expect(src).toContain("!blocked && balance !== null && balance < ECONOMICS.busFare");
    expect(src).toMatch(/kwanpass\.topup\.ghs|sessionStorage/);
    expect(src).toContain('params.get("amount")');
    expect(src).toContain("Money can&apos;t be added");
    expect(src).toContain('data-testid="topup-frozen"');
    expect(src).toContain("{!blocked ? (");
  });
});

