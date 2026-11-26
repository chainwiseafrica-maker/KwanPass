import { describe, expect, it } from "vitest";
import { clientAddress, createLimiter, demoMaxTopUp, originAllowed, topUpOverCap } from "./demo-guard.js";

describe("demo guard", () => {
  it("caps a public top-up and leaves local mode open", () => {
    expect(demoMaxTopUp({ DEMO_MODE: "1", DEMO_MAX_TOPUP_GHS: "100" })).toBe(1_000_000_000n);
    expect(demoMaxTopUp({})).toBeNull();
    const over = topUpOverCap(
      JSON.stringify({ card: "1001", amount: "101", method: "momo" }),
      "amount",
      { DEMO_MODE: "1", DEMO_MAX_TOPUP_GHS: "100" },
    );
    expect(over).toMatch(/100\.00 KGHS/);
    const pitch = topUpOverCap(
      JSON.stringify({ card: "1001", amount: "50", method: "momo" }),
      "amount",
      { DEMO_MODE: "1" },
    );
    expect(pitch).toBeNull();
  });

  it("rate limits one address and lets another through", () => {
    let now = 1_000;
    const allow = createLimiter(2, () => now);
    expect(allow("10.0.0.1")).toBe(true);
    expect(allow("10.0.0.1")).toBe(true);
    expect(allow("10.0.0.1")).toBe(false);
    expect(allow("10.0.0.2")).toBe(true);
    now += 60_001;
    expect(allow("10.0.0.1")).toBe(true);
  });

  it("reads the client address and the allowed origin", () => {
    expect(clientAddress("203.0.113.5, 10.0.0.1", "127.0.0.1")).toBe("203.0.113.5");
    expect(clientAddress(undefined, "127.0.0.1")).toBe("127.0.0.1");
    expect(originAllowed("https://kwanpass-web.onrender.com/", ["kwanpass-web.onrender.com"])).toBe(
      "https://kwanpass-web.onrender.com",
    );
    expect(originAllowed("https://evil.example", ["kwanpass-web.onrender.com"])).toBeNull();
  });
});
