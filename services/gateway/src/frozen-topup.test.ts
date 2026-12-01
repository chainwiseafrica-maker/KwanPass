import type { AddressInfo } from "node:net";
import { Keypair, StrKey } from "@stellar/stellar-sdk";
import { GHANA_CARD_OK, type CustomerInput } from "@kwanpass/clients";
import { describe, expect, it } from "vitest";
import { createGateway } from "./server.js";
import { policyFromConfig } from "./policy.js";

const C = () => StrKey.encodeContract(Buffer.from(Keypair.random().rawPublicKey()));

/** R10-J: a frozen card must never open SEP-24. */
describe("frozen card top-up gate", () => {
  it("returns 409 CARD_FROZEN and never starts a deposit", async () => {
    const started: unknown[] = [];
    const synced: CustomerInput[] = [];
    const fareEngine = C();
    const server = createGateway({
      rpcUrl: "http://127.0.0.1:9",
      networkPassphrase: "x",
      simSource: Keypair.random().publicKey(),
      fareEngine,
      policy: policyFromConfig({
        fareEngine,
        taxiTariff: C(),
        settlement: C(),
        kghsSac: C(),
        smartAccountWasmHashes: ["ab".repeat(32)],
      }),
      wasmOf: async () => "ab".repeat(32),
      submitter: { submit: async () => ({ hash: "h", status: "SUCCESS" }) },
      allowedOrigins: [],
      kghs: { code: "KGHS", issuer: Keypair.random().publicKey() },
      poolSecret: Keypair.random().secret(),
      anchorHomeDomain: "anchor.test",
      cardBlocked: async () => true,
      log: () => undefined,
      kycSync: async (input) => { synced.push(input); },
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      await fetch(`${base}/api/kyc`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ type: "rider", memo: "7092083", mobile_number: "0240000000", id_number: GHANA_CARD_OK }),
      });
      const res = await fetch(`${base}/api/topups/sep24`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ card: "7092083", amount: "10.00" }),
      });
      const body = (await res.json()) as { success?: boolean; error?: string; message?: string };
      expect(res.status).toBe(409);
      expect(body.success).toBe(false);
      expect(body.error).toBe("CARD_FROZEN");
      expect(body.message).toBe("This card is frozen. Money can't be added. Report it lost or contact support.");
      expect(started).toEqual([]);
    } finally {
      server.close();
    }
  });
});
