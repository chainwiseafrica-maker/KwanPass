import { describe, expect, it } from "vitest";
import { MODE_BUS, MODE_TRAIN } from "./fare.js";
import { defaultNetwork, TESTNET_PASSPHRASE, TESTNET_RPC_URL } from "./network.js";

describe("published testnet config", () => {
  it("points at testnet and the bus/train modes", () => {
    expect(defaultNetwork.rpcUrl).toBe(TESTNET_RPC_URL);
    expect(defaultNetwork.networkPassphrase).toBe(TESTNET_PASSPHRASE);
    expect(defaultNetwork.modes.bus).toBe(MODE_BUS);
    expect(defaultNetwork.modes.train).toBe(MODE_TRAIN);
    expect(defaultNetwork.contracts.fareEngine.startsWith("C")).toBe(true);
    expect(defaultNetwork.accounts.validator.startsWith("G")).toBe(true);
  });
});
