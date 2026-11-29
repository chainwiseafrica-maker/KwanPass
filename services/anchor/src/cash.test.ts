import { describe, expect, it } from "vitest";
import { Keypair } from "@stellar/stellar-sdk";
import { cashOutReady, mintForDeposit, withdrawToMomo, WITHDRAW_OFF, WITHDRAW_ON, type Treasury } from "./cash.js";
import { Paystack } from "./paystack.js";

function memoryTreasury(start = 0n): Treasury & { log: string[] } {
  let supply = start;
  const log: string[] = [];
  return {
    log,
    async supply() {
      return supply;
    },
    async mint(stroops) {
      supply += stroops;
      log.push(`mint ${stroops}`);
      return "mint-hash";
    },
    async burn(stroops) {
      supply -= stroops;
      log.push(`burn ${stroops}`);
      return "burn-hash";
    },
  };
}

function paystack(calls: string[]) {
  const fetchImpl: typeof fetch = async (url, init) => {
    calls.push(`${init?.method ?? "GET"} ${url}`);
    const path = String(url);
    if (path.endsWith("/transferrecipient")) {
      return new Response(JSON.stringify({ status: true, message: "ok", data: { recipient_code: "RCP_test" } }), { status: 200 });
    }
    if (path.endsWith("/transfer")) {
      return new Response(JSON.stringify({ status: true, message: "ok", data: { transfer_code: "TRF_test", reference: "r", status: "success" } }), { status: 200 });
    }
    return new Response(JSON.stringify({ status: false, message: "unexpected", data: null }), { status: 404 });
  };
  return new Paystack("sk_test_example", fetchImpl);
}

describe("withdraw advertisement", () => {
  it("stays off unless a Paystack test key and the issuer seed are both set", () => {
    expect(cashOutReady({})).toBe(false);
    expect(cashOutReady({ PAYSTACK_SECRET_KEY: "sk_test_x" })).toBe(false);
    expect(cashOutReady({ PAYSTACK_SECRET_KEY: "sk_live_x", ISSUER_SECRET: Keypair.random().secret() })).toBe(false);
    expect(cashOutReady({ PAYSTACK_SECRET_KEY: "sk_test_x", ISSUER_SECRET: Keypair.random().secret() })).toBe(true);
    expect(WITHDRAW_OFF).toMatch(/stays off/);
    expect(WITHDRAW_ON).toMatch(/test mode/);
  });
});

describe("KGHS supply and Paystack test transfer", () => {
  it("mints a deposit into supply and burns the same amount on withdraw", async () => {
    const treasury = memoryTreasury(1_000_000_000n);
    const minted = await mintForDeposit(treasury, "10.00", "dep-1");
    expect(minted.supply).toBe(1_000_000_000n + 100_000_000n);
    const calls: string[] = [];
    const paid = await withdrawToMomo(
      { treasury, paystack: paystack(calls) },
      { amountGhs: "10.00", phone: "0551234987", provider: "MTN", reference: "wd-1" },
    );
    expect(paid.burnHash).toBe("burn-hash");
    expect(paid.transferCode).toBe("TRF_test");
    expect(paid.supply).toBe(1_000_000_000n);
    expect(calls.map((call) => call.split(" ").slice(1).join(" "))).toEqual([
      "https://api.paystack.co/transferrecipient",
      "https://api.paystack.co/transfer",
    ]);
  });

  it("does not call Paystack when the burn would not match supply", async () => {
    const treasury = memoryTreasury(50_000_000n);
    treasury.burn = async () => "burn-hash";
    const calls: string[] = [];
    await expect(
      withdrawToMomo({ treasury, paystack: paystack(calls) }, { amountGhs: "10.00", phone: "0551234987", provider: "MTN", reference: "wd-2" }),
    ).rejects.toThrow(/Burn did not match supply/);
    expect(calls).toEqual([]);
  });

  it("refuses a live Paystack key", async () => {
    const fetchImpl: typeof fetch = async () => {
      throw new Error("should not be called");
    };
    const live = new Paystack("sk_live_secret", fetchImpl);
    await expect(live.createMomoRecipient({ name: "A", phone: "0551234987", provider: "MTN" })).rejects.toThrow(/test mode only/);
  });
});
