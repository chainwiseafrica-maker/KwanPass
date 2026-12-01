import type { AddressInfo } from "node:net";
import { Contract, Keypair, nativeToScVal, StrKey, xdr } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { GHANA_CARD_OK, GHANA_CARD_REJECT, type CustomerInput } from "@kwanpass/clients";
import { createGateway } from "./server.js";
import { policyFromConfig } from "./policy.js";

const C = () => StrKey.encodeContract(Buffer.from(Keypair.random().rawPublicKey()));
const cfg = { fareEngine: C(), taxiTariff: C(), settlement: C(), kghsSac: C(), smartAccountWasmHashes: ["ab".repeat(32)] };

function trip(driver: string): string {
  const hash = Buffer.alloc(32, 7);
  const op = new Contract(cfg.taxiTariff).call(
    "pay_trip",
    nativeToScVal(driver, { type: "address" }),
    nativeToScVal(1, { type: "u64" }),
    nativeToScVal(1, { type: "u32" }),
    nativeToScVal(0, { type: "u32" }),
    nativeToScVal(1000, { type: "u32" }),
    nativeToScVal(0, { type: "u32" }),
    xdr.ScVal.scvBytes(hash),
  );
  return (op as unknown as { body: { invokeHostFunctionOp: { hostFunction: xdr.HostFunction } } }).body.invokeHostFunctionOp.hostFunction.toXDR("base64");
}

async function boot() {
  const submitted: string[] = [];
  const synced: CustomerInput[] = [];
  const server = createGateway({
    rpcUrl: "http://127.0.0.1:9",
    networkPassphrase: "x",
    simSource: Keypair.random().publicKey(),
    fareEngine: cfg.fareEngine,
    policy: policyFromConfig(cfg),
    wasmOf: async () => "ab".repeat(32),
    submitter: { submit: async (func: string) => { submitted.push(func); return { hash: "h", status: "SUCCESS" }; } },
    allowedOrigins: [],
    kghs: { code: "KGHS", issuer: Keypair.random().publicKey() },
    cardBlocked: async () => false,
    log: () => undefined,
    kycSync: async (input) => { synced.push(input); },
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const call = async (path: string, body?: unknown) => {
    const res = await fetch(`${base}${path}`, { method: body === undefined ? "GET" : "PUT", headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, body: (await res.json()) as { error?: string; message?: string; upgrade?: boolean; success?: boolean; data?: { customer?: { status?: string; id?: string }; body?: { status?: string } } } };
  };
  const post = async (path: string, body: unknown) => {
    const res = await fetch(`${base}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    return { status: res.status, body: (await res.json()) as { error?: string; message?: string; upgrade?: boolean } };
  };
  return { close: () => server.close(), call, post, submitted, synced };
}

describe("gateway KYC limits", () => {
  it("refuses the first top-up until the light check, then still refuses an amount over the normal limit", async () => {
    const t = await boot();
    try {
      const blocked = await t.post("/api/topups/sep24", { card: "42", amount: "20.00" });
      expect(blocked.status).toBe(403);
      expect(blocked.body.error).toBe("verification_needed");
      expect(blocked.body.message).toMatch(/Nothing was charged/);
      const saved = await t.call("/api/kyc", { type: "rider", memo: "42", mobile_number: "0240000000", id_number: GHANA_CARD_OK });
      expect(saved.status).toBe(200);
      expect(saved.body.data?.customer?.status).toBe("ACCEPTED");
      expect(t.synced).toHaveLength(1);
      const over = await t.post("/api/topups/sep24", { card: "42", amount: "100.00" });
      expect(over.status).toBe(403);
      expect(over.body.upgrade).toBe(true);
      const refused = await t.call("/api/kyc", { type: "rider", memo: "99", mobile_number: "0240000000", id_number: GHANA_CARD_REJECT });
      expect(refused.body.data?.body?.status).toBe("REJECTED");
    } finally {
      t.close();
    }
  });

  it("does not sponsor a meter charge or treat a photo payload as a file we store", async () => {
    const t = await boot();
    try {
      const driver = C();
      const before = await t.post("/api/relay", { func: trip(driver), auth: [] });
      expect(before.status).toBe(403);
      expect(before.body.error).toBe("verification_needed");
      expect(t.submitted).toEqual([]);
      const leaked = await t.call("/api/kyc", { type: "driver", account: driver, id_number: GHANA_CARD_OK, photo_id_front: `data:image/jpeg;base64,${"A".repeat(80)}`, photo_id_back: "device" });
      expect(leaked.status).toBe(400);
      expect(leaked.body.message).toMatch(/phone/i);
      expect(t.submitted).toEqual([]);
      const ok = await t.call("/api/kyc", { type: "driver", account: driver, id_number: GHANA_CARD_OK, photo_id_front: "device", photo_id_back: "device" });
      expect(ok.status).toBe(200);
      const after = await t.post("/api/relay", { func: trip(driver), auth: [] });
      expect(after.status).toBe(200);
      expect(t.submitted).toHaveLength(1);
    } finally {
      t.close();
    }
  });
});
