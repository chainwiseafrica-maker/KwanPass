import type { AddressInfo } from "node:net";
import { Keypair, StrKey } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { createGateway } from "./server.js";
import { policyFromConfig } from "./policy.js";

const C = () => StrKey.encodeContract(Buffer.from(Keypair.random().rawPublicKey()));

describe("card change rate limit (B4-2)", () => {
  it("limits issue/replace per wallet, not per IP, and names the wait", async () => {
    const fareEngine = C();
    const owner = C();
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
      adminSecret: Keypair.random().secret(),
      cardProofSecret: "s",
      poolSecret: Keypair.random().secret(),
      issuePerHour: 10,
      kghs: { code: "KGHS", issuer: Keypair.random().publicKey() },
      nextCard: (() => {
        let n = 7_100_000;
        return () => BigInt(n++);
      })(),
      log: () => undefined,
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const { port } = server.address() as AddressInfo;

    async function issue() {
      return fetch(`http://127.0.0.1:${port}/api/cards/issue`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ owner, forceNew: true }),
      });
    }

    // First 10 may fail upstream (no RPC) but must not be RATE_LIMITED by wallet.
    let limited = 0;
    for (let i = 0; i < 10; i += 1) {
      const res = await issue();
      const body = (await res.json()) as { error?: string; message?: string };
      if (body.error === "RATE_LIMITED") limited += 1;
    }
    expect(limited).toBe(0);

    const eleventh = await issue();
    const body = (await eleventh.json()) as { error?: string; message?: string };
    expect(eleventh.status).toBe(429);
    expect(body.error).toBe("RATE_LIMITED");
    expect(body.message).toMatch(/this wallet/i);
    expect(body.message).toMatch(/Try again in about/i);
    expect(body.message).not.toMatch(/this network/i);

    // A different wallet on the same IP still has budget.
    const other = await fetch(`http://127.0.0.1:${port}/api/cards/issue`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ owner: C(), forceNew: true }),
    });
    const otherBody = (await other.json()) as { error?: string };
    expect(otherBody.error).not.toBe("RATE_LIMITED");

    server.close();
  });
});
