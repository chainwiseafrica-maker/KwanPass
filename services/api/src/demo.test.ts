import { describe, expect, it } from "vitest";
import { TESTNET_PASSPHRASE } from "@kwanpass/clients";
import { assertDemoNetwork, demoPolicyFromEnv, utcDayStart } from "./demo.js";

describe("demo policy", () => {
  it("stays off unless DEMO_MODE is set", () => {
    expect(demoPolicyFromEnv({})).toBeNull();
    expect(demoPolicyFromEnv({ DEMO_MODE: "0" })).toBeNull();
  });

  it("uses the public caps", () => {
    const policy = demoPolicyFromEnv({ DEMO_MODE: "1" });
    expect(policy).toEqual({
      maxTopUp: 1_000_000_000n,
      cardDaily: 2_000_000_000n,
      globalDaily: 4_000_000_000n,
      poolReserve: 0n,
    });
  });

  it("refuses a passphrase or RPC that is not Testnet", () => {
    expect(() => assertDemoNetwork(TESTNET_PASSPHRASE, "https://soroban-testnet.stellar.org")).not.toThrow();
    expect(() => assertDemoNetwork("Public Global Stellar Network ; September 2015", "https://soroban-testnet.stellar.org")).toThrow(
      /Testnet/,
    );
    expect(() => assertDemoNetwork(TESTNET_PASSPHRASE, "https://soroban.stellar.org")).toThrow(/Testnet/);
  });

  it("starts the UTC day on a midnight boundary", () => {
    expect(utcDayStart(86_400_000)).toBe(86_400_000);
    expect(utcDayStart(86_400_000 + 5)).toBe(86_400_000);
  });
});
