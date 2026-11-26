import { describe, expect, it } from "vitest";
import { scrubValue } from "./log.js";

describe("log scrubber", () => {
  it("drops secret fields and stellar seeds", () => {
    const cleaned = scrubValue({
      payment_ref: "kp_abc",
      webhookSecret: "do-not-log",
      note: "payer SAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA sent funds",
    }) as Record<string, unknown>;
    expect(cleaned.webhookSecret).toBeUndefined();
    expect(cleaned.payment_ref).toBe("kp_abc");
    expect(String(cleaned.note)).not.toMatch(/^S[A-Z2-7]{55}$/);
    expect(String(cleaned.note)).toContain("[redacted]");
    expect(String(cleaned.note)).not.toContain("SAAAAAAAAA");
  });
});
