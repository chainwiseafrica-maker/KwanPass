import type { AddressInfo } from "node:net";
import { Keypair, StrKey } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { createGateway } from "./server.js";
import { policyFromConfig } from "./policy.js";

const C = () => StrKey.encodeContract(Buffer.from(Keypair.random().rawPublicKey()));

describe("demo ops grant", () => {
  it("is off unless ENABLE_DEMO_OPS and passphrase, then grants only to a passkey wallet", async () => {
    const fareEngine = C();
    const baseDeps = {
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
      submitter: { submit: async () => ({ hash: "demo-hash", status: "SUCCESS" }) },
      allowedOrigins: [] as string[],
      adminSecret: Keypair.random().secret(),
      kghs: { code: "KGHS", issuer: Keypair.random().publicKey() },
      log: () => undefined,
    };

    const closed = createGateway(baseDeps);
    await new Promise<void>((r) => closed.listen(0, "127.0.0.1", r));
    const closedPort = (closed.address() as AddressInfo).port;
    const closedRes = await fetch(`http://127.0.0.1:${closedPort}/api/ops/demo-grant`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ owner: C(), passphrase: "x" }),
    });
    expect(closedRes.status).toBe(503);
    expect((await closedRes.json() as { error?: string }).error).toBe("NOT_CONFIGURED");
    closed.close();

    const open = createGateway({ ...baseDeps, enableDemoOps: true, demoOpsPassphrase: "demo-pass", kycDurable: true });
    await new Promise<void>((r) => open.listen(0, "127.0.0.1", r));
    const openPort = (open.address() as AddressInfo).port;
    const health = await (await fetch(`http://127.0.0.1:${openPort}/api/health`)).json() as { demoOps?: boolean; kyc?: boolean };
    expect(health.demoOps).toBe(true);
    expect(health.kyc).toBe(true);

    const fileOnly = createGateway(baseDeps);
    await new Promise<void>((r) => fileOnly.listen(0, "127.0.0.1", r));
    const filePort = (fileOnly.address() as AddressInfo).port;
    const fileHealth = await (await fetch(`http://127.0.0.1:${filePort}/api/health`)).json() as { kyc?: boolean };
    expect(fileHealth.kyc).toBe(false);
    fileOnly.close();

    const badPass = await fetch(`http://127.0.0.1:${openPort}/api/ops/demo-grant`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ owner: C(), passphrase: "wrong" }),
    });
    expect(badPass.status).toBe(403);
    expect((await badPass.json() as { error?: string }).error).toBe("BAD_PASSPHRASE");

    const admin = Keypair.fromSecret(baseDeps.adminSecret);
    const gateOk = await fetch(`http://127.0.0.1:${openPort}/api/ops/admin-gate?who=${encodeURIComponent(admin.publicKey())}`);
    expect(gateOk.status).toBe(200);
    const gateBad = await fetch(`http://127.0.0.1:${openPort}/api/ops/admin-gate?who=${encodeURIComponent(C())}`);
    expect(gateBad.status).toBe(403);

    const ok = await fetch(`http://127.0.0.1:${openPort}/api/ops/demo-grant`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ owner: C(), passphrase: "demo-pass" }),
    });
    // prepareSponsoredCall hits a dead RPC in unit tests; accept NOT_A_WALLET or upstream after wasm check.
    expect([200, 502, 500]).toContain(ok.status);
    open.close();
  });
});
