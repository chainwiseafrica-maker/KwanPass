import { describe, expect, it } from "vitest";
import { Address, Contract, Keypair, nativeToScVal, StrKey, xdr } from "@stellar/stellar-sdk";
import { cardProof, verifyCardProof } from "./cards.js";
import { checkHostFunction, policyFromConfig } from "./policy.js";
import { paymentRef, parsePoolPayments, toStroops } from "./watcher.js";

const C = () => StrKey.encodeContract(Buffer.from(Keypair.random().rawPublicKey()));
const cfg = { fareEngine: C(), taxiTariff: C(), settlement: C(), kghsSac: C(), smartAccountWasmHashes: ["ab".repeat(32)] };
const policy = policyFromConfig(cfg);
const noWasm = async () => null;

function invokeFunc(contract: string, fn: string): string {
  const op = new Contract(contract).call(fn, nativeToScVal(1, { type: "u32" }));
  return (op as unknown as { body: { invokeHostFunctionOp: { hostFunction: xdr.HostFunction } } }).body.invokeHostFunctionOp.hostFunction.toXDR("base64");
}

describe("relay policy", () => {
  it("sponsors allow-listed KwanPass calls", async () => {
    const d = await checkHostFunction(policy, invokeFunc(cfg.fareEngine, "tap_seq"), [], noWasm);
    expect(d).toMatchObject({ ok: true, kind: "invoke", fn: "tap_seq" });
  });
  it("refuses admin functions and unknown contracts", async () => {
    expect((await checkHostFunction(policy, invokeFunc(cfg.fareEngine, "set_cfg"), [], noWasm)).ok).toBe(false);
    expect((await checkHostFunction(policy, invokeFunc(cfg.fareEngine, "bind_card"), [], noWasm)).ok).toBe(false);
    expect((await checkHostFunction(policy, invokeFunc(C(), "transfer"), [], noWasm)).ok).toBe(false);
  });
  it("sponsors smart-account self-calls only for approved wasm", async () => {
    const wallet = C();
    const ok = await checkHostFunction(policy, invokeFunc(wallet, "add_signer"), [], async () => "ab".repeat(32));
    expect(ok).toMatchObject({ ok: true, kind: "smart-account" });
    const bad = await checkHostFunction(policy, invokeFunc(wallet, "add_signer"), [], async () => "cd".repeat(32));
    expect(bad.ok).toBe(false);
  });
  it("rejects garbage and oversize input", async () => {
    expect((await checkHostFunction(policy, "not-xdr", [], noWasm)).ok).toBe(false);
    expect((await checkHostFunction(policy, invokeFunc(cfg.fareEngine, "tap"), Array(9).fill(""), noWasm)).ok).toBe(false);
  });
});

describe("card proof", () => {
  it("verifies only the issuer's proof for that card", () => {
    const p = cardProof("s3cret", 42n);
    expect(p).toMatch(/^[0-9a-f]{32}$/);
    expect(verifyCardProof("s3cret", 42n, p)).toBe(true);
    expect(verifyCardProof("s3cret", 43n, p)).toBe(false);
    expect(verifyCardProof("other", 42n, p)).toBe(false);
    expect(verifyCardProof("s3cret", 42n, "zz")).toBe(false);
  });
});

describe("pool watcher", () => {
  const pool = Keypair.random().publicKey();
  const issuer = Keypair.random().publicKey();
  const base = { type: "payment", to: pool, from: issuer, asset_code: "KGHS", asset_issuer: issuer, amount: "12.5000000", transaction_hash: "h", paging_token: "1", transaction_successful: true };
  it("credits KGHS payments with a card memo", () => {
    const out = parsePoolPayments([{ ...base, id: "1", transaction: { memo_type: "id", memo: "5002" } }], { pool, assetCode: "KGHS", assetIssuer: issuer });
    expect(out).toEqual([{ id: "1", card: 5002n, amount: 125_000_000n, txHash: "h", from: issuer }]);
  });
  it("ignores other assets, outgoing payments, missing memos", () => {
    const deps = { pool, assetCode: "KGHS", assetIssuer: issuer };
    expect(parsePoolPayments([{ ...base, id: "2", asset_code: "USDC", transaction: { memo_type: "id", memo: "1" } }], deps)).toEqual([]);
    expect(parsePoolPayments([{ ...base, id: "3", to: issuer, transaction: { memo_type: "id", memo: "1" } }], deps)).toEqual([]);
    expect(parsePoolPayments([{ ...base, id: "4", transaction: { memo_type: "text", memo: "1" } }], deps)).toEqual([]);
  });
  it("derives a stable 32-byte ref and exact stroops", () => {
    expect(paymentRef("123").length).toBe(32);
    expect(paymentRef("123").equals(paymentRef("123"))).toBe(true);
    expect(toStroops("0.0000001")).toBe(1n);
    expect(toStroops("100")).toBe(1_000_000_000n);
  });
});
void Address;
