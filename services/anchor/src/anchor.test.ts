import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { settle, toPesewas, type DepositDeps } from "./deposits.js";
import { hasAudience, signJwt, verifyJwt } from "./jwt.js";
import { verifyPaystackSignature, type Paystack } from "./paystack.js";
import type { PlatformClient } from "./platform.js";
import { DepositStore } from "./store.js";

function deps(verify: { status: string; amount: number; currency?: string }) {
  const calls: string[] = [];
  let paid = 0;
  const d: DepositDeps = {
    store: new DepositStore(":memory:"),
    platform: {
      rpc: async (m: string) => {
        calls.push(m);
        return {} as never;
      },
      getTransaction: async () => ({ id: "t1", sep: "24", kind: "deposit", status: "pending_anchor", destination_account: "GPOOL", memo: "5002", memo_type: "id", amount_out: { amount: "10.00", asset: "x" } }),
    } as unknown as PlatformClient,
    paystack: { verify: async () => ({ status: true, message: "", data: { reference: "r", channel: "mobile_money", gateway_response: "Approved", id: 1, currency: "GHS", ...verify } }) } as unknown as Paystack,
    payer: {
      pay: async () => {
        paid++;
        await new Promise((r) => setTimeout(r, 20));
        return "hash" + paid;
      },
    },
    assetId: "stellar:KGHS:G",
    log: () => undefined,
  };
  return { d, calls, paid: () => paid };
}

describe("settle", () => {
  it("verifies with Paystack, sends KGHS once even under concurrent callers", async () => {
    const { d, calls, paid } = deps({ status: "success", amount: 1000 });
    d.store.insert({ reference: "r", transaction_id: "t1", amount: "10.00", method: "momo" });
    const results = await Promise.all([settle(d, "r"), settle(d, "r"), settle(d, "r")]);
    const final = await settle(d, "r");
    expect(paid()).toBe(1);
    expect(final?.state).toBe("completed");
    expect(final?.stellar_tx).toBe("hash1");
    expect(calls.filter((c) => c === "notify_offchain_funds_received")).toHaveLength(1);
    expect(calls.filter((c) => c === "notify_onchain_funds_sent")).toHaveLength(1);
    expect(results.length).toBe(3);
  });
  it("refuses amount mismatches", async () => {
    const { d, paid } = deps({ status: "success", amount: 999 });
    d.store.insert({ reference: "r", transaction_id: "t1", amount: "10.00", method: "momo" });
    expect((await settle(d, "r"))?.state).toBe("failed");
    expect(paid()).toBe(0);
  });
  it("waits while Paystack is pending", async () => {
    const { d, paid } = deps({ status: "ongoing", amount: 1000 });
    d.store.insert({ reference: "r", transaction_id: "t1", amount: "10.00", method: "momo" });
    expect((await settle(d, "r"))?.state).toBe("awaiting_payment");
    expect(paid()).toBe(0);
  });
});

describe("crypto helpers", () => {
  it("round-trips HS256 JWTs and checks audience", () => {
    const t = signJwt("k".repeat(32), { aud: ["platform_api"], jti: "x" }, 60);
    const c = verifyJwt("k".repeat(32), t);
    expect(hasAudience(c, "platform_api")).toBe(true);
    expect(() => verifyJwt("j".repeat(32), t)).toThrow();
    expect(() => verifyJwt("k".repeat(32), signJwt("k".repeat(32), {}, -10))).toThrow();
  });
  it("verifies Paystack webhook signatures", () => {
    const body = Buffer.from('{"event":"charge.success"}');
    const sig = createHmac("sha512", "sk_test_x").update(body).digest("hex");
    expect(verifyPaystackSignature("sk_test_x", body, sig)).toBe(true);
    expect(verifyPaystackSignature("sk_test_y", body, sig)).toBe(false);
    expect(verifyPaystackSignature("sk_test_x", body, undefined)).toBe(false);
  });
  it("converts cedis to pesewas exactly", () => {
    expect(toPesewas("10.00")).toBe(1000);
    expect(toPesewas("0.5")).toBe(50);
    expect(toPesewas("12")).toBe(1200);
  });
});
