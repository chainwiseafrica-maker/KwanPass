import { describe, expect, it } from "vitest";
import { Address, Contract, Keypair, nativeToScVal, Operation, StrKey, xdr } from "@stellar/stellar-sdk";
import { mkdtempSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { cardProof, IssuedCards, randomVirtualCard, verifyCardProof } from "./cards.js";
import { clientIp, createGateway } from "./server.js";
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

describe("ops role relay", () => {
  it("sponsors the scoped ops calls (the contract checks the role)", async () => {
    for (const fn of ["ops_set_card_blocked", "ops_set_validator_active", "ops_refund"]) {
      expect(await checkHostFunction(policy, invokeFunc(cfg.fareEngine, fn), [], noWasm)).toMatchObject({ ok: true, fn });
    }
    expect((await checkHostFunction(policy, invokeFunc(cfg.fareEngine, "set_ops"), [], noWasm)).ok).toBe(false);
    expect((await checkHostFunction(policy, invokeFunc(cfg.fareEngine, "set_card_blocked"), [], noWasm)).ok).toBe(false);
    expect((await checkHostFunction(policy, invokeFunc(cfg.fareEngine, "upgrade"), [], noWasm)).ok).toBe(false);
  });
  it("sponsors owner_set_recovery and still refuses a caller-chosen refund destination", async () => {
    expect(await checkHostFunction(policy, invokeFunc(cfg.fareEngine, "owner_set_recovery"), [], noWasm)).toMatchObject({
      ok: true,
      kind: "invoke",
      fn: "owner_set_recovery",
    });
    expect((await checkHostFunction(policy, invokeFunc(cfg.fareEngine, "ops_refund_to"), [], noWasm)).ok).toBe(false);
  });
});

describe("virtual card issuing", () => {
  it("picks ids in the virtual range", () => {
    expect(randomVirtualCard(() => 0)).toBe(7_000_000n);
    expect(randomVirtualCard(() => 0.9999999)).toBe(7_999_999n);
  });
  it("remembers one card per wallet across restarts", () => {
    const file = path.join(mkdtempSync(path.join(tmpdir(), "kp-")), "issued.json");
    const a = new IssuedCards(file);
    a.set("CWALLET", 7_000_123n);
    expect(new IssuedCards(file).get("CWALLET")).toBe(7_000_123n);
    expect(new IssuedCards(file).get("COTHER")).toBeNull();
  });
  async function post(wasm: string | null, owner: string, route = "/api/cards/issue", extra: Record<string, unknown> = {}) {
    const server = createGateway({
      rpcUrl: "http://127.0.0.1:9", networkPassphrase: "x", simSource: Keypair.random().publicKey(), fareEngine: cfg.fareEngine,
      policy, wasmOf: async () => wasm, submitter: { submit: async () => { throw new Error("no submit in tests"); } },
      allowedOrigins: [], opsInviteCode: "open-sesame", adminSecret: Keypair.random().secret(), cardProofSecret: "s", kghs: { code: "KGHS", issuer: Keypair.random().publicKey() }, log: () => undefined,
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const { port } = server.address() as AddressInfo;
    const res = await fetch(`http://127.0.0.1:${port}${route}`, { method: "POST", body: JSON.stringify({ owner, ...extra }) });
    server.close();
    return { status: res.status, body: (await res.json()) as { error?: string } };
  }
  it("issues only to deployed passkey wallets of an approved build", async () => {
    expect((await post("ab".repeat(32), Keypair.random().publicKey())).status).toBe(400);
    expect(await post("cd".repeat(32), C())).toMatchObject({ status: 403, body: { error: "NOT_A_WALLET" } });
    expect(await post(null, C())).toMatchObject({ status: 403, body: { error: "NOT_A_WALLET" } });
  });
  it("grants the ops role only with the invite code and only to a passkey wallet", async () => {
    expect(await post("ab".repeat(32), C(), "/api/ops/enrol", { code: "guess" })).toMatchObject({ status: 403, body: { error: "BAD_CODE" } });
    expect(await post("cd".repeat(32), C(), "/api/ops/enrol", { code: "open-sesame" })).toMatchObject({ status: 403, body: { error: "NOT_A_WALLET" } });
    expect((await post("ab".repeat(32), Keypair.random().publicKey(), "/api/ops/enrol", { code: "open-sesame" })).status).toBe(400);
  });
});

function invokeWith(contract: string, fn: string, args: xdr.ScVal[]): string {
  const op = new Contract(contract).call(fn, ...args);
  return (op as unknown as { body: { invokeHostFunctionOp: { hostFunction: xdr.HostFunction } } }).body.invokeHostFunctionOp.hostFunction.toXDR("base64");
}

describe("relay allowlist is exactly what the app calls (G-02, G-03)", () => {
  it("refuses FareEngine functions the app never relays", async () => {
    for (const fn of ["tap", "top_up", "top_up_ref", "bind_card", "set_ops", "set_cfg", "owner_transfer"]) {
      expect((await checkHostFunction(policy, invokeFunc(cfg.fareEngine, fn), [], noWasm)).ok, fn).toBe(false);
    }
    for (const fn of ["tap_seq", "tap_batch", "owner_block_card", "owner_withdraw", "owner_set_recovery", "ops_set_card_blocked", "ops_set_validator_active", "ops_refund"]) {
      expect((await checkHostFunction(policy, invokeFunc(cfg.fareEngine, fn), [], noWasm)).ok, fn).toBe(true);
    }
  });
  it("refuses KGHS SAC transfers and other Settlement/Taxi functions", async () => {
    expect((await checkHostFunction(policy, invokeFunc(cfg.kghsSac, "transfer"), [], noWasm)).ok).toBe(false);
    expect((await checkHostFunction(policy, invokeFunc(cfg.kghsSac, "approve"), [], noWasm)).ok).toBe(false);
    expect((await checkHostFunction(policy, invokeFunc(cfg.settlement, "set_cfg"), [], noWasm)).ok).toBe(false);
    expect((await checkHostFunction(policy, invokeFunc(cfg.settlement, "withdraw"), [], noWasm)).ok).toBe(true);
    expect((await checkHostFunction(policy, invokeFunc(cfg.taxiTariff, "set_tariff"), [], noWasm)).ok).toBe(false);
    expect((await checkHostFunction(policy, invokeFunc(cfg.taxiTariff, "allow_driver"), [], noWasm)).ok).toBe(false);
    expect((await checkHostFunction(policy, invokeFunc(cfg.taxiTariff, "bind_tap"), [], noWasm)).ok).toBe(false);
    expect((await checkHostFunction(policy, invokeFunc(cfg.taxiTariff, "authorize_tap"), [], noWasm)).ok).toBe(true);
  });
  it("refuses smart-account execute, upgrade and policy changes even for an approved wallet", async () => {
    const wallet = C();
    const approved = async () => "ab".repeat(32);
    for (const fn of ["execute", "upgrade", "add_policy", "remove_policy"]) {
      expect((await checkHostFunction(policy, invokeFunc(wallet, fn), [], approved)).ok, fn).toBe(false);
    }
    expect((await checkHostFunction(policy, invokeFunc(wallet, "add_signer"), [], approved)).ok).toBe(true);
  });
  it("sponsors only approved-wasm wallet deploys", async () => {
    const deploy = (hash: string) =>
      (Operation.createCustomContract({ address: Address.fromString(Keypair.random().publicKey()), wasmHash: Buffer.from(hash, "hex"), salt: Buffer.alloc(32, 1) }) as unknown as {
        body: { invokeHostFunctionOp: { hostFunction: xdr.HostFunction } };
      }).body.invokeHostFunctionOp.hostFunction.toXDR("base64");
    expect(await checkHostFunction(policy, deploy("ab".repeat(32)), [], noWasm)).toMatchObject({ ok: true, kind: "deploy" });
    expect((await checkHostFunction(policy, deploy("cd".repeat(32)), [], noWasm)).ok).toBe(false);
  });
});

describe("pay_trip guard rails (G-03)", () => {
  const trip = (driver: string, metres: number, wait: number, nArgs = 7) =>
    invokeWith(cfg.taxiTariff, "pay_trip", [
      nativeToScVal(driver, { type: "address" }),
      nativeToScVal(7_000_001n, { type: "u64" }),
      nativeToScVal(1, { type: "u32" }),
      nativeToScVal(1, { type: "u32" }),
      nativeToScVal(metres, { type: "u32" }),
      nativeToScVal(wait, { type: "u32" }),
      nativeToScVal(Buffer.alloc(32, 7), { type: "bytes" }),
    ].slice(0, nArgs));
  const wallet = C();
  const asWallet = async (id: string) => (id === wallet ? "ab".repeat(32) : null);
  it("sponsors a passkey-wallet driver within bounds", async () => {
    expect(await checkHostFunction(policy, trip(wallet, 3200, 240), [], asWallet)).toMatchObject({ ok: true, fn: "pay_trip" });
    expect((await checkHostFunction(policy, trip(wallet, 200_000, 7_200), [], asWallet)).ok).toBe(true);
  });
  it("refuses a bare account, an unknown contract and a non-wallet driver", async () => {
    expect((await checkHostFunction(policy, trip(Keypair.random().publicKey(), 100, 0), [], asWallet)).ok).toBe(false);
    expect((await checkHostFunction(policy, trip(C(), 100, 0), [], asWallet)).ok).toBe(false);
  });
  it("refuses out-of-range distance and wait, and malformed argument lists", async () => {
    expect((await checkHostFunction(policy, trip(wallet, 200_001, 0), [], asWallet)).ok).toBe(false);
    expect((await checkHostFunction(policy, trip(wallet, 0, 7_201), [], asWallet)).ok).toBe(false);
    expect((await checkHostFunction(policy, trip(wallet, 100, 0, 3), [], asWallet)).ok).toBe(false);
  });
  it("with TAXI_DRIVERS set, sponsors only the listed drivers", async () => {
    const listed = policyFromConfig({ ...cfg, taxiDrivers: [wallet] });
    expect((await checkHostFunction(listed, trip(wallet, 100, 0), [], asWallet)).ok).toBe(true);
    const other = C();
    expect((await checkHostFunction(listed, trip(other, 100, 0), [], async () => "ab".repeat(32))).ok).toBe(false);
  });
});

describe("client IP for rate limits (G-01)", () => {
  const req = (xff: string | undefined, remote = "10.0.0.9") =>
    ({ headers: xff === undefined ? {} : { "x-forwarded-for": xff }, socket: { remoteAddress: remote } }) as unknown as Parameters<typeof clientIp>[0];
  it("takes the right-most trusted hop, never the client-supplied left-most entry", () => {
    expect(clientIp(req("6.6.6.6, 203.0.113.7"), 1)).toBe("203.0.113.7");
    expect(clientIp(req("1.1.1.1, 2.2.2.2, 203.0.113.7"), 1)).toBe("203.0.113.7");
    expect(clientIp(req("6.6.6.6, 203.0.113.7, 198.51.100.1"), 2)).toBe("203.0.113.7");
  });
  it("on Render (Cloudflare edge last) the real client is the 2nd entry from the right", () => {
    expect(clientIp(req("66.66.66.66, 41.66.1.2, 172.70.242.36"), 2)).toBe("41.66.1.2");
    expect(clientIp(req("41.66.1.2, 172.70.242.36"), 2)).toBe("41.66.1.2");
    expect(clientIp(req("172.70.242.36"), 2)).toBe("10.0.0.9");
  });
  it("falls back to the socket when there is no proxy header or hops is 0", () => {
    expect(clientIp(req(undefined), 1)).toBe("10.0.0.9");
    expect(clientIp(req("6.6.6.6"), 0)).toBe("10.0.0.9");
    expect(clientIp(req("6.6.6.6"), 2)).toBe("10.0.0.9");
  });
  it("a forged X-Forwarded-For prefix does not reset the relay limit; another real client is counted separately", async () => {
    const server = createGateway({
      rpcUrl: "http://127.0.0.1:9", networkPassphrase: "x", simSource: Keypair.random().publicKey(), fareEngine: cfg.fareEngine,
      policy, wasmOf: noWasm, submitter: { submit: async () => { throw new Error("no submit"); } },
      allowedOrigins: [], relayPerMinute: 3, trustProxyHops: 1, kghs: { code: "KGHS", issuer: Keypair.random().publicKey() }, log: () => undefined,
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const { port } = server.address() as AddressInfo;
    const hit = async (xff: string) =>
      (await fetch(`http://127.0.0.1:${port}/api/relay`, { method: "POST", headers: { "x-forwarded-for": xff }, body: JSON.stringify({ func: "x" }) })).status;
    const real = "203.0.113.50";
    const seen: number[] = [];
    for (let i = 0; i < 5; i += 1) seen.push(await hit(`10.9.8.${i}, ${real}`));
    expect(seen).toEqual([403, 403, 403, 429, 429]);
    expect(await hit("10.9.8.99, 203.0.113.51")).toBe(403);
    server.close();
  });
  it("limits sponsored wallet deploys per real client per day", async () => {
    const deploy = (Operation.createCustomContract({ address: Address.fromString(Keypair.random().publicKey()), wasmHash: Buffer.from("ab".repeat(32), "hex"), salt: Buffer.alloc(32, 2) }) as unknown as {
      body: { invokeHostFunctionOp: { hostFunction: xdr.HostFunction } };
    }).body.invokeHostFunctionOp.hostFunction.toXDR("base64");
    let submitted = 0;
    const server = createGateway({
      rpcUrl: "http://127.0.0.1:9", networkPassphrase: "x", simSource: Keypair.random().publicKey(), fareEngine: cfg.fareEngine,
      policy, wasmOf: noWasm, submitter: { submit: async () => { submitted += 1; return { hash: "h", status: "SUCCESS" } as never; } },
      allowedOrigins: [], deployPerDay: 2, trustProxyHops: 1, kghs: { code: "KGHS", issuer: Keypair.random().publicKey() }, log: () => undefined,
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const { port } = server.address() as AddressInfo;
    const hit = async (xff: string) =>
      (await fetch(`http://127.0.0.1:${port}/api/relay`, { method: "POST", headers: { "x-forwarded-for": xff }, body: JSON.stringify({ func: deploy }) })).status;
    expect([await hit("1.1.1.1, 203.0.113.60"), await hit("2.2.2.2, 203.0.113.60"), await hit("3.3.3.3, 203.0.113.60")]).toEqual([200, 200, 429]);
    expect(await hit("1.1.1.1, 203.0.113.61")).toBe(200);
    expect(submitted).toBe(3);
    server.close();
  });
});

describe("validator self-enrolment (W-02, W-21)", () => {
  const operator = Keypair.random().publicKey();
  async function boot(over: Record<string, unknown> = {}) {
    const created: string[] = [];
    const submits: string[] = [];
    const known = new Set<string>();
    const server = createGateway({
      rpcUrl: "http://127.0.0.1:9", networkPassphrase: "x", simSource: Keypair.random().publicKey(), fareEngine: cfg.fareEngine,
      policy, wasmOf: noWasm, submitter: { submit: async (f: string) => { submits.push(f); return { hash: "reg" }; } },
      allowedOrigins: [], adminSecret: Keypair.random().secret(), cardProofSecret: "s", kghs: { code: "KGHS", issuer: Keypair.random().publicKey() }, trustProxyHops: 1, log: () => undefined,
      demoOperator: operator,
      accounts: { exists: async (a: string) => known.has(a), create: async (a: string) => { created.push(a); known.add(a); return "acct"; } },
      ...over,
    } as never);
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const { port } = server.address() as AddressInfo;
    const call = async (path: string, body?: unknown, xff = "203.0.113.9") => {
      const res = await fetch(`http://127.0.0.1:${port}${path}`, { method: body === undefined ? "GET" : "POST", headers: { "x-forwarded-for": xff }, body: body === undefined ? undefined : JSON.stringify(body) });
      return { status: res.status, body: (await res.json()) as { error?: string; data?: Record<string, unknown> } & Record<string, unknown> };
    };
    return { call, created, submits, known, close: () => server.close() };
  }
  it("is closed (503) unless a demo operator and account funder are configured", async () => {
    const t = await boot({ demoOperator: undefined, enrolmentEnabled: true });
    expect(await t.call("/api/validators/enrol", { address: Keypair.random().publicKey() })).toMatchObject({ status: 503, body: { error: "NOT_CONFIGURED" } });
    t.close();
  });
  it("stays closed when the operator and funder are configured until an admin enables enrolment", async () => {
    const dev = Keypair.random().publicKey();
    const closed = await boot({ readValidator: async () => null });
    expect((await closed.call(`/api/validators/status?address=${dev}`)).body).toMatchObject({ enrolmentOpen: false });
    expect(await closed.call("/api/validators/enrol", { address: dev })).toMatchObject({ status: 503, body: { error: "NOT_CONFIGURED" } });
    expect(closed.created).toEqual([]);
    expect(closed.submits).toEqual([]);
    closed.close();
  });
  it("rejects anything but a G account", async () => {
    const t = await boot({ enrolmentEnabled: true });
    expect((await t.call("/api/validators/enrol", { address: C() })).status).toBe(400);
    expect((await t.call("/api/validators/status?address=nope")).status).toBe(400);
    t.close();
  });
  it("reports status: unregistered, registered without account, ready", async () => {
    const dev = Keypair.random().publicKey();
    let reg: { operator: string; active: boolean } | null = null;
    const t = await boot({ readValidator: async () => reg });
    expect((await t.call(`/api/validators/status?address=${dev}`)).body).toMatchObject({ registered: false, accountExists: false, ready: false, enrolmentOpen: false });
    const open = await boot({ readValidator: async () => reg, enrolmentEnabled: true });
    expect((await open.call(`/api/validators/status?address=${dev}`)).body).toMatchObject({ enrolmentOpen: true });
    open.close();
    reg = { operator, active: true };
    expect((await t.call(`/api/validators/status?address=${dev}`)).body).toMatchObject({ registered: true, accountExists: false, ready: false });
    t.known.add(dev);
    expect((await t.call(`/api/validators/status?address=${dev}`)).body).toMatchObject({ registered: true, accountExists: true, ready: true });
    t.close();
  });
  it("is idempotent: a ready phone creates and submits nothing; a registered phone without an account only gets the account", async () => {
    const dev = Keypair.random().publicKey();
    const t = await boot({ readValidator: async () => ({ operator, active: true }), enrolmentEnabled: true });
    const first = await t.call("/api/validators/enrol", { address: dev });
    expect(first.body.data).toMatchObject({ registered: true, accountCreated: true });
    expect(t.created).toEqual([dev]);
    const again = await t.call("/api/validators/enrol", { address: dev });
    expect(again.body.data).toMatchObject({ already: true });
    expect(t.created).toEqual([dev]);
    expect(t.submits).toEqual([]);
    t.close();
  });
  it("never re-activates a phone an operator switched off", async () => {
    const t = await boot({ readValidator: async () => ({ operator, active: false }), enrolmentEnabled: true });
    expect(await t.call("/api/validators/enrol", { address: Keypair.random().publicKey() })).toMatchObject({ status: 403, body: { error: "VALIDATOR_DISABLED" } });
    expect(t.created).toEqual([]);
    t.close();
  });
  it("caps sign-ups per IP and per day", async () => {
    const perIp = await boot({ readValidator: async () => ({ operator, active: true }), enrolPerHour: 2, enrolmentEnabled: true });
    const codes: number[] = [];
    for (let i = 0; i < 3; i += 1) codes.push((await perIp.call("/api/validators/enrol", { address: Keypair.random().publicKey() })).status);
    expect(codes).toEqual([200, 200, 429]);
    expect((await perIp.call("/api/validators/enrol", { address: Keypair.random().publicKey() }, "198.51.100.7")).status).toBe(200);
    perIp.close();
    const perDay = await boot({ readValidator: async () => ({ operator, active: true }), enrolPerDay: 1, enrolmentEnabled: true });
    expect((await perDay.call("/api/validators/enrol", { address: Keypair.random().publicKey() }, "1.1.1.1")).status).toBe(200);
    expect((await perDay.call("/api/validators/enrol", { address: Keypair.random().publicKey() }, "2.2.2.2")).status).toBe(429);
    perDay.close();
  });
});

describe("upstream errors", () => {
  const seed = `S${"A".repeat(55)}`;
  async function failUpstream(message: string) {
    const logs: string[] = [];
    const server = createGateway({
      rpcUrl: "http://127.0.0.1:9",
      networkPassphrase: "x",
      simSource: Keypair.random().publicKey(),
      fareEngine: cfg.fareEngine,
      policy,
      wasmOf: noWasm,
      submitter: { submit: async () => { throw new Error(message); } },
      allowedOrigins: [],
      kghs: { code: "KGHS", issuer: Keypair.random().publicKey() },
      log: (_event, data) => logs.push(JSON.stringify(data)),
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const { port } = server.address() as AddressInfo;
    const res = await fetch(`http://127.0.0.1:${port}/api/relay`, {
      method: "POST",
      body: JSON.stringify({ func: invokeFunc(cfg.fareEngine, "tap_seq") }),
    });
    const body = (await res.json()) as { error?: string; message?: string };
    server.close();
    return { status: res.status, body, text: JSON.stringify(body), logs: logs.join("\n") };
  }

  it("upstream_errors_are_not_echoed", async () => {
    expect(seed).toMatch(/^S[A-Z2-7]{55}$/);
    expect(seed).toHaveLength(56);
    const upstream = `secret-upstream-detail ${seed} Error(Contract, #4) tail`;
    const got = await failUpstream(upstream);
    expect(got.status).toBe(502);
    expect(got.body.error).toBe("UPSTREAM");
    expect(got.body.message).toBe("Error(Contract, #4)");
    expect(got.text).not.toContain(seed);
    expect(got.text).not.toContain("secret-upstream-detail");
    expect(got.logs).not.toContain(seed);
    expect(got.logs).toContain("S***");
  });

  it("upstream_errors_without_a_token_use_the_fixed_string", async () => {
    const got = await failUpstream(`secret-upstream-detail ${seed} and nothing else`);
    expect(got.status).toBe(502);
    expect(got.body.error).toBe("UPSTREAM");
    expect(got.body.message).toBe("Upstream request failed.");
    expect(got.text).not.toContain(seed);
    expect(got.text).not.toContain("secret-upstream-detail");
  });

  it("maps Auth ExistingValue to a cashier-safe tap message (KP-003)", async () => {
    const got = await failUpstream(`HostError: Error(Auth, ExistingValue) ${seed}`);
    expect(got.status).toBe(502);
    expect(got.body.message).toBe("Tap could not be confirmed. Check the receipt or try again.");
    expect(got.text).not.toContain("ExistingValue");
    expect(got.text).not.toContain(seed);
  });
});
