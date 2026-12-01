import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { WITHDRAW_OFF, type Treasury } from "./cash.js";
import { settle, toPesewas, EXPIRY_GRACE_SECONDS, type DepositDeps } from "./deposits.js";
import { SubmitRejected, codesFromResultXdr, horizonPayer, paymentFailureMessage, raiseTerminalSubmit, type Lookup, type Payer, type PreparedPayment } from "./stellar.js";
import { Account, Asset, Keypair, Networks } from "@stellar/stellar-sdk";
import { hasAudience, signJwt, verifyJwt } from "./jwt.js";
import { Paystack, verifyPaystackSignature } from "./paystack.js";
import type { PlatformClient } from "./platform.js";
import { DepositStore } from "./store.js";

/** A fake ledger: one account, one sequence number. An envelope applies at most once, and only before its maxTime. */
export function fakeNetwork(opts: { dropReplies?: number } = {}) {
  let seq = 100;
  let drops = opts.dropReplies ?? 0;
  const envelopes = new Map<string, PreparedPayment & { seq: number }>();
  const applied = new Map<string, number>(); // hash -> seq
  const usedSeq = new Set<number>();
  let paidOut = 0;
  let nowSec = Math.floor(Date.now() / 1000);
  const payer: Payer = {
    async prepare() {
      seq += 1;
      const p = { hash: "h" + seq, xdr: "x" + seq, maxTime: nowSec + 120, seq };
      envelopes.set(p.xdr, p);
      return p;
    },
    async submit(xdr) {
      const env = envelopes.get(xdr)!;
      // The network applies a given sequence number once; a repeat is rejected (tx_bad_seq), never paid again.
      if (!applied.has(env.hash) && !usedSeq.has(env.seq) && nowSec <= env.maxTime) {
        applied.set(env.hash, env.seq);
        usedSeq.add(env.seq);
        paidOut += 1;
      }
      if (drops > 0) {
        drops -= 1;
        throw new Error("timeout: no reply from Horizon"); // applied (or not), but we never heard
      }
    },
    async lookup(hash): Promise<Lookup> {
      return applied.has(hash) ? "success" : "notfound";
    },
  };
  return { payer, paidOut: () => paidOut, advance: (s: number) => (nowSec += s), dropNext: (n: number) => (drops = n), envelopes: () => envelopes.size };
}

function deps(verify: { status: string; amount: number; currency?: string }, net = fakeNetwork()) {
  const calls: string[] = [];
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
    payer: net.payer,
    assetId: "stellar:KGHS:G",
    log: () => undefined,
  };
  return { d, calls, paid: () => net.paidOut(), net };
}

describe("settle", () => {
  it("verifies with Paystack, sends KGHS once even under concurrent callers", async () => {
    const { d, calls, paid } = deps({ status: "success", amount: 1000 });
    d.store.insert({ reference: "r", transaction_id: "t1", amount: "10.00", method: "momo" });
    const results = await Promise.all([settle(d, "r"), settle(d, "r"), settle(d, "r")]);
    const final = await settle(d, "r");
    expect(paid()).toBe(1);
    expect(final?.state).toBe("completed");
    expect(final?.stellar_tx).toBe("h101");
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

describe("exactly-once KGHS payment when Horizon gives no reply", () => {
  it("applied-but-no-reply: retry finds the SAME envelope on the ledger and does not pay again", async () => {
    const net = fakeNetwork({ dropReplies: 1 });
    const { d, calls, paid } = deps({ status: "success", amount: 1000 }, net);
    d.store.insert({ reference: "r", transaction_id: "t1", amount: "10.00", method: "momo" });
    const first = await settle(d, "r"); // submit applied on-chain but the reply was lost
    expect(first?.state).toBe("paid");
    expect(first?.pay_hash).toBeTruthy();
    expect(paid()).toBe(1);
    const hash = first!.pay_hash;
    const second = await settle(d, "r");
    expect(second?.state).toBe("completed");
    expect(second?.stellar_tx).toBe(hash);
    expect(net.envelopes()).toBe(1); // never built a second payment
    expect(paid()).toBe(1);
    expect(calls.filter((c) => c === "notify_onchain_funds_sent")).toHaveLength(1);
  });
  it("lost-before-apply: retry resubmits the identical envelope and pays once", async () => {
    const net = fakeNetwork();
    const { d, paid } = deps({ status: "success", amount: 1000 }, net);
    // First submit never reaches the network; reply lost.
    const real = net.payer.submit;
    let first = true;
    net.payer.submit = async (x) => {
      if (first) {
        first = false;
        throw new Error("socket hang up");
      }
      return real(x);
    };
    d.store.insert({ reference: "r", transaction_id: "t1", amount: "10.00", method: "momo" });
    expect((await settle(d, "r"))?.state).toBe("paid");
    expect(paid()).toBe(0);
    const done = await settle(d, "r");
    expect(done?.state).toBe("completed");
    expect(net.envelopes()).toBe(1);
    expect(paid()).toBe(1);
  });
  it("only builds a new envelope after the old one expired un-applied", async () => {
    const net = fakeNetwork();
    const { d, paid } = deps({ status: "success", amount: 1000 }, net);
    const real = net.payer.submit;
    net.payer.submit = async () => {
      throw new Error("never reached the network");
    };
    d.store.insert({ reference: "r", transaction_id: "t1", amount: "10.00", method: "momo" });
    await settle(d, "r");
    net.advance(120 + EXPIRY_GRACE_SECONDS + 5);
    net.payer.submit = real;
    // The fake clock is not Date.now(); emulate expiry by shrinking the stored deadline.
    const row = d.store.get("r")!;
    d.store.savePayment("r", { hash: row.pay_hash!, xdr: row.pay_xdr!, maxTime: Math.floor(Date.now() / 1000) - 60 });
    const done = await settle(d, "r");
    expect(done?.state).toBe("completed");
    expect(net.envelopes()).toBe(2);
    expect(paid()).toBe(1);
  });
  it("an underfunded submit is permanent: the result codes are logged and a second poll does not pay again", async () => {
    const net = fakeNetwork();
    const { d, calls } = deps({ status: "success", amount: 1000 }, net);
    const logs: { event: string; data: Record<string, unknown> }[] = [];
    d.log = (event, data) => logs.push({ event, data });
    let submits = 0;
    net.payer.submit = async () => {
      submits += 1;
      const err = new Error("Transaction submission failed. Server responded: 400 Bad Request");
      Object.assign(err, { response: { data: { extras: { result_codes: { transaction: "tx_failed", operations: ["op_underfunded"] } } } } });
      throw err;
    };
    d.store.insert({ reference: "kpa_a3f854c77d47_0a4316804f4f", transaction_id: "t1", amount: "10.00", method: "momo" });
    const first = await settle(d, "kpa_a3f854c77d47_0a4316804f4f");
    expect(first?.state).toBe("failed");
    expect(first?.detail).toMatch(/op_underfunded/);
    expect(first?.detail).toMatch(/float is empty/);
    expect(first?.detail).toMatch(/kpa_a3f854c77d47_0a4316804f4f/);
    expect(logs.some((row) => row.event === "payment_submit_unknown" && JSON.stringify(row.data).includes("op_underfunded"))).toBe(true);
    expect(calls.filter((c) => c === "notify_transaction_error")).toHaveLength(1);
    const second = await settle(d, "kpa_a3f854c77d47_0a4316804f4f");
    expect(second?.state).toBe("failed");
    expect(submits).toBe(1);
    expect(net.paidOut()).toBe(0);
  });

  it("a recorded underfunded result does not build another envelope", async () => {
    const net = fakeNetwork();
    const { d, calls } = deps({ status: "success", amount: 2000 }, net);
    d.store.insert({ reference: "r", transaction_id: "t1", amount: "20.00", method: "card" });
    d.store.transition("r", ["awaiting_payment"], "paid");
    const env = await net.payer.prepare({ destination: "GPOOL", amount: "20.00" });
    d.store.savePayment("r", env);
    let prepares = 0;
    const orig = net.payer.prepare.bind(net.payer);
    net.payer.prepare = async (input) => {
      prepares += 1;
      return orig(input);
    };
    net.payer.lookup = async () => "failed";
    net.payer.failureCodes = async () => ({ transaction: "tx_failed", operations: ["op_underfunded"] });
    const row = await settle(d, "r");
    expect(row?.state).toBe("failed");
    expect(row?.detail).toMatch(/tx_failed\/op_underfunded/);
    expect(prepares).toBe(0);
    expect(calls.filter((c) => c === "notify_transaction_error")).toHaveLength(1);
  });

  it("pays the Paystack-verified amount when the platform amount_out has changed", async () => {
    const net = fakeNetwork();
    const { d } = deps({ status: "success", amount: 1000 }, net);
    const amounts: string[] = [];
    const orig = net.payer.prepare.bind(net.payer);
    net.payer.prepare = async (input) => {
      amounts.push(input.amount);
      return orig(input);
    };
    (d.platform as { getTransaction: DepositDeps["platform"]["getTransaction"] }).getTransaction = async () => ({
      id: "t1",
      sep: "24",
      kind: "deposit",
      status: "pending_anchor",
      destination_account: "GPOOL",
      memo: "7092083",
      memo_type: "id",
      amount_out: { amount: "20.00", asset: "x" },
    });
    d.store.insert({ reference: "r", transaction_id: "t1", amount: "10.00", method: "momo" });
    const row = await settle(d, "r");
    expect(row?.state).toBe("completed");
    expect(amounts).toEqual(["10.00"]);
  });

  it("a crashed worker's stale 'sending' row resumes from its saved envelope", async () => {
    const net = fakeNetwork();
    const { d, paid } = deps({ status: "success", amount: 1000 }, net);
    d.store.insert({ reference: "r", transaction_id: "t1", amount: "10.00", method: "momo" });
    d.store.transition("r", ["awaiting_payment"], "sending", {});
    const env = await net.payer.prepare({ destination: "G", amount: "10.00" });
    d.store.savePayment("r", env);
    await net.payer.submit(env.xdr); // applied, then the process died
    // Force the row to look old.
    (d.store as unknown as { db: { exec(s: string): void } }).db.exec("UPDATE deposits SET updated_at = 0 WHERE reference = 'r'");
    // It was already marked paid by Paystack verify in the real flow; emulate that.
    const after = await settle(d, "r");
    expect(after?.state).toBe("completed");
    expect(after?.stellar_tx).toBe(env.hash);
    expect(paid()).toBe(1);
  });
});

describe("Horizon result codes", () => {
  it("decodes the live underfunded result and writes a human message", () => {
    // Result XDR of 32b36837f0c13b26… (ledger 5995210): tx_failed / payment underfunded.
    const codes = codesFromResultXdr("AAAAAAAAAGT/////AAAAAQAAAAAAAAAB/////gAAAAA=");
    expect(codes).toEqual({ transaction: "tx_failed", operations: ["op_underfunded"] });
    const message = paymentFailureMessage(codes, "kpa_a3f854c77d47_0a4316804f4f");
    expect(message).toMatch(/float is empty/);
    expect(message).toMatch(/tx_failed\/op_underfunded/);
    expect(paymentFailureMessage({ transaction: "tx_bad_seq", operations: [] }, "r")).toBeNull();
    expect(paymentFailureMessage({ transaction: "tx_too_late", operations: [] }, "r")).toBeNull();
  });

  it("parses GHS amounts to stroops for the float check", async () => {
    const { amountToStroops } = await import("./stellar.js");
    expect(amountToStroops("50.00")).toBe(500_000_000n);
    expect(amountToStroops("0.50")).toBe(5_000_000n);
    expect(amountToStroops("48")).toBe(480_000_000n);
  });

  it("names the remaining float when it cannot cover the top-up", async () => {
    const { floatShortReason } = await import("./stellar.js");
    expect(floatShortReason(0n)).toBe("Testnet liquidity is empty — wait for a refill.");
    expect(floatShortReason(80_000_000n)).toBe(
      "Only GHS 8.00 left in the Testnet float — try that or less, or wait for a refill.",
    );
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

describe("SEP-24 interactive page", () => {
  const SECRET = "s".repeat(32);
  async function boot(over: Partial<{ status: string; memo: string }> = {}) {
    const { signJwt } = await import("./jwt.js");
    const { createAnchorServer } = await import("./server.js");
    const server = createAnchorServer({
      ...deps({ status: "ongoing", amount: 0 }).d,
      platform: {
        getTransaction: async () => ({ id: "t1", sep: "24", kind: "deposit", status: over.status ?? "incomplete", memo: over.memo ?? "7372102", memo_type: "id", amount_expected: { amount: "20.00", asset: "x" }, amount_in: { amount: "20.00", asset: "x" } }),
        rpc: async () => ({}),
      } as never,
      publicUrl: "http://localhost",
      interactiveJwtSecret: SECRET,
      callbackSecret: SECRET,
      sessionSecret: SECRET,
      paystackSecret: "sk_test_x",
      testMode: true,
      explorerBase: "https://stellar.expert/explorer/testnet",
      networkLabel: "Testnet",
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    const token = signJwt(SECRET, { aud: "sep24_interactive", jti: "t1" }, 60);
    return { server, base, token };
  }

  it("serves the branded page with a strict CSP and no external requests", async () => {
    const { server, base, token } = await boot();
    try {
      const res = await fetch(`${base}/sep24/interactive?transaction_id=t1&token=${token}`);
      const html = await res.text();
      expect(res.status).toBe(200);
      const csp = res.headers.get("content-security-policy") ?? "";
      expect(csp).toContain("default-src 'self'");
      expect(csp).toContain("font-src 'self'");
      expect(csp).toContain("connect-src 'self'");
      expect(html).toContain("Top up card");
      expect(html).toContain("7372102");
      expect(html).toContain("Testnet · Paystack test mode");
      // selectors the e2e scripts drive
      for (const id of ['id="go"', 'id="phone"', 'id="email"', 'id="amount"']) expect(html).toContain(id);
      // no third-party hosts: only same-origin assets, the SVG namespace and the explorer link in the JSON config
      const hosts = [...html.matchAll(/https?:\/\/[^"'\s<)\\]+/g)].map((m) => m[0]);
      expect(hosts.every((h) => h.startsWith("https://stellar.expert/") || h.startsWith("http://www.w3.org/"))).toBe(true);
    } finally {
      server.close();
    }
  });

  it("escapes the card number from the Anchor Platform", async () => {
    const { server, base, token } = await boot({ memo: '"><script>alert(1)</script>' });
    try {
      const html = await (await fetch(`${base}/sep24/interactive?transaction_id=t1&token=${token}`)).text();
      expect(html).not.toContain("<script>alert(1)");
      expect(html).toContain("&lt;script&gt;");
    } finally {
      server.close();
    }
  });

  it("serves Archivo from this origin, immutable and as woff2", async () => {
    const { server, base } = await boot();
    try {
      const res = await fetch(`${base}/sep24/assets/archivo.woff2`);
      const bytes = Buffer.from(await res.arrayBuffer());
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe("font/woff2");
      expect(res.headers.get("cache-control")).toContain("immutable");
      expect(bytes.subarray(0, 4).toString()).toBe("wOF2");
    } finally {
      server.close();
    }
  });

  it("the client script is valid JavaScript and uses no template literals", async () => {
    const { PAGE_JS } = await import("./page-script.js");
    expect(() => new Function(PAGE_JS)).not.toThrow();
    expect(PAGE_JS).not.toContain("`");
  });

  it("locks a preset amount and does not repeat pay/get or network tiles", async () => {
    const { server, base, token } = await boot();
    try {
      const html = await (await fetch(`${base}/sep24/interactive?transaction_id=t1&token=${token}`)).text();
      expect(html).toContain('id="amount-fixed"');
      expect(html).toContain('id="change-amt"');
      expect(html).toContain('data-amount-locked="1"');
      expect(html).toContain('id="amount-edit" hidden');
      expect(html).toContain('id="provider"');
      expect(html).not.toContain("You pay");
      expect(html).not.toContain(">Fee<");
      expect(html).not.toContain("You get");
      expect(html).not.toContain(">Network</legend>");
      expect(html).not.toContain('name="provider" type="radio"');
      expect(html).not.toContain('name="provider" value="vod"');
    } finally {
      server.close();
    }
  });

  it("a refresh during pending_anchor shows the timeline and the support reference", async () => {
    const { createAnchorServer } = await import("./server.js");
    const { signJwt } = await import("./jwt.js");
    const baseDeps = deps({ status: "ongoing", amount: 0 }).d;
    baseDeps.store.insert({ reference: "kpa_a3f854c77d47_0a4316804f4f", transaction_id: "t1", amount: "10.00", method: "momo" });
    baseDeps.store.transition("kpa_a3f854c77d47_0a4316804f4f", ["awaiting_payment"], "paid");
    const server = createAnchorServer({
      ...baseDeps,
      platform: {
        getTransaction: async () => ({ id: "t1", sep: "24", kind: "deposit", status: "pending_anchor", memo: "7092083", memo_type: "id", amount_in: { amount: "10.00", asset: "x" } }),
        rpc: async () => ({}),
      } as never,
      publicUrl: "http://localhost",
      interactiveJwtSecret: SECRET,
      callbackSecret: SECRET,
      sessionSecret: SECRET,
      paystackSecret: "sk_test_x",
      testMode: true,
      explorerBase: "https://stellar.expert/explorer/testnet",
      networkLabel: "Testnet",
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    const token = signJwt(SECRET, { aud: "sep24_interactive", jti: "t1" }, 60);
    try {
      const res = await fetch(`${base}/sep24/interactive?transaction_id=t1&token=${token}`);
      const html = await res.text();
      expect(res.status).toBe(200);
      expect(html).not.toContain("This top-up is pending_anchor");
      expect(html).not.toContain("Already started");
      expect(html).toContain("KGHS sent on Stellar");
      expect(html).toContain("taking longer than usual");
      expect(html).toContain("kpa_a3f854c77d47_0a4316804f4f");
      expect(html).toContain("7092083");
    } finally {
      server.close();
    }
  });

  it("the return page from Paystack's card checkout shows the card and amount again", async () => {
    const { server, base } = await boot({ status: "pending_user_transfer_start" });
    try {
      const { signJwt } = await import("./jwt.js");
      const session = signJwt(SECRET, { sub: "t1", aud: "kwanpass-sep24-session" }, 60);
      const html = await (await fetch(`${base}/sep24/resume?session=${encodeURIComponent(session)}&reference=kpa_x`)).text();
      expect(html).toContain("7372102");
      expect(html).toContain('"resume":true');
      expect(html).toContain('"amount":"20.00"');
    } finally {
      server.close();
    }
  });
});

describe("A-02: no charge before the destination can hold KGHS", () => {
  async function bootPay(canReceive: (a: string) => Promise<{ ok: true } | { ok: false; reason: string }>) {
    const { createAnchorServer } = await import("./server.js");
    const rpcCalls: string[] = [];
    const charges: string[] = [];
    const SECRET = "s".repeat(32);
    const server = createAnchorServer({
      ...deps({ status: "ongoing", amount: 0 }).d,
      platform: {
        getTransaction: async () => ({ id: "t1", sep: "24", kind: "deposit", status: "incomplete", destination_account: "GNOTRUST", memo: "7372102", memo_type: "id" }),
        rpc: async (m: string) => {
          rpcCalls.push(m);
          return {};
        },
      } as never,
      paystack: {
        chargeMomo: async () => {
          charges.push("momo");
          return { status: true, message: "", data: { status: "pay_offline" } };
        },
      } as never,
      canReceive,
      publicUrl: "http://localhost",
      interactiveJwtSecret: SECRET,
      callbackSecret: SECRET,
      sessionSecret: SECRET,
      paystackSecret: "sk_test_x",
      testMode: true,
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    await fetch(`${base}/callbacks/customer`, {
      method: "PUT",
      headers: { authorization: `Bearer ${signJwt(SECRET, { aud: "callback_api" }, 60)}`, "content-type": "application/json" },
      body: JSON.stringify({ type: "rider", memo: "7372102", mobile_number: "0240000000", id_number: "GHA-000000001-0" }),
    });
    const session = signJwt(SECRET, { sub: "t1", aud: "kwanpass-sep24-session" }, 60);
    const post = () =>
      fetch(`${base}/sep24/pay`, {
        method: "POST",
        body: JSON.stringify({ session, amount: "10.00", method: "momo", phone: "0551234987", email: "a@b.co" }),
      });
    return { server, post, rpcCalls, charges };
  }

  it("refuses with 409, asks Paystack for nothing and moves no transaction state", async () => {
    const { server, post, rpcCalls, charges } = await bootPay(async () => ({ ok: false, reason: "The destination account has no KGHS trustline yet." }));
    try {
      const res = await post();
      expect(res.status).toBe(409);
      expect(await res.text()).toContain("Nothing was charged");
      expect(charges).toEqual([]);
      expect(rpcCalls).toEqual([]);
    } finally {
      server.close();
    }
  });
  it("charges as before when the trustline exists", async () => {
    const { server, post, charges } = await bootPay(async () => ({ ok: true }));
    try {
      const res = await post();
      expect(res.status).toBe(200);
      expect(charges).toEqual(["momo"]);
    } finally {
      server.close();
    }
  });
});

describe("A-02b: no charge when the distribution float is short (KP-002)", () => {
  async function bootFloat(floatReady: (amount: string) => Promise<{ ok: true } | { ok: false; reason: string }>) {
    const { createAnchorServer } = await import("./server.js");
    const charges: string[] = [];
    const SECRET = "s".repeat(32);
    const server = createAnchorServer({
      ...deps({ status: "ongoing", amount: 0 }).d,
      platform: {
        getTransaction: async () => ({
          id: "t1",
          sep: "24",
          kind: "deposit",
          status: "incomplete",
          destination_account: "GDESTINATIONACCOUNT0000000000000000000000000000000",
          memo: "7372102",
          memo_type: "id",
        }),
        rpc: async () => ({}),
      } as never,
      paystack: {
        chargeMomo: async () => {
          charges.push("momo");
          return { status: true, message: "", data: { status: "pay_offline" } };
        },
      } as never,
      canReceive: async () => ({ ok: true as const }),
      floatReady,
      publicUrl: "http://localhost",
      interactiveJwtSecret: SECRET,
      callbackSecret: SECRET,
      sessionSecret: SECRET,
      paystackSecret: "sk_test_x",
      testMode: true,
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    await fetch(`${base}/callbacks/customer`, {
      method: "PUT",
      headers: { authorization: `Bearer ${signJwt(SECRET, { aud: "callback_api" }, 60)}`, "content-type": "application/json" },
      body: JSON.stringify({ type: "rider", memo: "7372102", mobile_number: "0240000000", id_number: "GHA-000000001-0" }),
    });
    const session = signJwt(SECRET, { sub: "t1", aud: "kwanpass-sep24-session" }, 60);
    const post = () =>
      fetch(`${base}/sep24/pay`, {
        method: "POST",
        body: JSON.stringify({ session, amount: "50.00", method: "momo", phone: "0551234987", email: "a@b.co" }),
      });
    return { server, post, charges };
  }

  it("refuses with 409 and does not call Paystack when float is empty", async () => {
    const { server, post, charges } = await bootFloat(async () => ({
      ok: false,
      reason: "Testnet liquidity is empty — try a smaller amount or wait.",
    }));
    try {
      const res = await post();
      const body = await res.text();
      expect(res.status).toBe(409);
      expect(body).toMatch(/Testnet liquidity is empty/);
      expect(body).toMatch(/Nothing was charged/);
      expect(charges).toEqual([]);
    } finally {
      server.close();
    }
  });

  it("charges when float covers the amount", async () => {
    const { server, post, charges } = await bootFloat(async () => ({ ok: true }));
    try {
      const res = await post();
      expect(res.status).toBe(200);
      expect(charges).toEqual(["momo"]);
    } finally {
      server.close();
    }
  });
});

function horizonError(code: string): Error {
  return Object.assign(new Error("Horizon"), { response: { data: { extras: { result_codes: { transaction: code } } } } });
}

describe("anchor submit errors", () => {
  it("surfaces tx_bad_seq and tx_too_late from mocked Horizon responses", async () => {
    expect(() => raiseTerminalSubmit(horizonError("tx_bad_seq"))).toThrow(SubmitRejected);
    expect(() => raiseTerminalSubmit(horizonError("tx_too_late"))).toThrow(SubmitRejected);
    expect(() => raiseTerminalSubmit(horizonError("tx_bad_auth"))).not.toThrow();
    const kp = Keypair.random();
    const dest = Keypair.random().publicKey();
    const codes = ["tx_bad_seq", "tx_too_late"];
    const payer = horizonPayer({
      horizonUrl: "http://127.0.0.1:9",
      networkPassphrase: Networks.TESTNET,
      distributionSecret: kp.secret(),
      asset: new Asset("KGHS", Keypair.random().publicKey()),
      server: {
        loadAccount: async () => new Account(kp.publicKey(), "100"),
        submitTransaction: async () => {
          throw horizonError(codes.shift() ?? "tx_bad_seq");
        },
        transactions: () => ({
          transaction: () => ({
            call: async () => {
              throw Object.assign(new Error("missing"), { response: { status: 404 } });
            },
          }),
        }),
      },
    });
    const prepared = await payer.prepare({ destination: dest, amount: "1.00" });
    await expect(payer.submit(prepared.xdr)).rejects.toMatchObject({ code: "tx_bad_seq" });
    const again = await payer.prepare({ destination: dest, amount: "1.00" });
    await expect(payer.submit(again.xdr)).rejects.toMatchObject({ code: "tx_too_late" });
  });

  it("rebuilds with a fresh sequence after tx_too_late when the hash never applied", async () => {
    const applied = new Set<string>();
    let prepares = 0;
    const payer: Payer = {
      async prepare() {
        prepares += 1;
        return { hash: `h${prepares}`, xdr: `x${prepares}`, maxTime: Math.floor(Date.now() / 1000) + 120 };
      },
      async submit(xdr) {
        if (xdr === "x1") throw new SubmitRejected("tx_too_late");
        applied.add("h2");
      },
      async lookup(hash): Promise<Lookup> {
        return applied.has(hash) ? "success" : "notfound";
      },
    };
    const { d } = deps({ status: "success", amount: 1000 });
    d.payer = payer;
    d.store.insert({ reference: "r", transaction_id: "t1", amount: "10.00", method: "momo" });
    const row = await settle(d, "r");
    expect(prepares).toBe(2);
    expect(row?.state).toBe("completed");
    expect(row?.stellar_tx).toBe("h2");
    expect(applied.has("h1")).toBe(false);
  });

  it("does not build a second envelope when tx_bad_seq belongs to a hash that already succeeded", async () => {
    let prepares = 0;
    const payer: Payer = {
      async prepare() {
        prepares += 1;
        return { hash: "landed", xdr: "x", maxTime: Math.floor(Date.now() / 1000) + 120 };
      },
      async submit() {
        throw new SubmitRejected("tx_bad_seq");
      },
      async lookup(): Promise<Lookup> {
        return "success";
      },
    };
    const { d } = deps({ status: "success", amount: 1000 });
    d.payer = payer;
    d.store.insert({ reference: "r", transaction_id: "t1", amount: "10.00", method: "momo" });
    const row = await settle(d, "r");
    expect(prepares).toBe(1);
    expect(row?.stellar_tx).toBe("landed");
    expect(row?.state).toBe("completed");
  });
});

describe("SEP-24 interactive withdraw", () => {
  const SECRET = "s".repeat(32);

  function memoryTreasury(start: bigint): Treasury & { supplyNow: () => bigint } {
    let supply = start;
    return {
      supplyNow: () => supply,
      async supply() {
        return supply;
      },
      async mint(stroops) {
        supply += stroops;
        return "mint-hash";
      },
      async burn(stroops) {
        supply -= stroops;
        return "burn-hash";
      },
    };
  }

  function testPaystack(trace: string[]) {
    const fetchImpl: typeof fetch = async (url) => {
      const path = String(url);
      if (path.endsWith("/transferrecipient")) {
        trace.push("recipient");
        return new Response(JSON.stringify({ status: true, message: "ok", data: { recipient_code: "RCP_test" } }), { status: 200 });
      }
      if (path.endsWith("/transfer")) {
        trace.push("transfer");
        return new Response(JSON.stringify({ status: true, message: "ok", data: { transfer_code: "TRF_test", reference: "r", status: "success" } }), { status: 200 });
      }
      return new Response(JSON.stringify({ status: false, message: "unexpected", data: null }), { status: 404 });
    };
    return new Paystack("sk_test_x", fetchImpl);
  }

  it("stays off when the Paystack test key and issuer seed are not both configured", async () => {
    const { createAnchorServer } = await import("./server.js");
    const { signJwt } = await import("./jwt.js");
    const server = createAnchorServer({
      ...deps({ status: "ongoing", amount: 0 }).d,
      platform: {
        getTransaction: async () => ({ id: "t1", sep: "24", kind: "withdrawal", status: "incomplete", amount_in: { amount: "10.00", asset: "iso4217:GHS" } }),
        rpc: async () => ({}),
      } as never,
      publicUrl: "http://localhost",
      interactiveJwtSecret: SECRET,
      callbackSecret: SECRET,
      sessionSecret: SECRET,
      paystackSecret: "sk_test_x",
      testMode: true,
      withdrawEnabled: false,
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    try {
      const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
      const token = signJwt(SECRET, { aud: "sep24_interactive", jti: "t1" }, 60);
      const html = await (await fetch(`${base}/sep24/interactive?transaction_id=t1&token=${token}`)).text();
      expect(html).toContain(WITHDRAW_OFF);
      expect(html).not.toContain("Withdraw to mobile money");
      const session = signJwt(SECRET, { sub: "t1", aud: "kwanpass-sep24-session" }, 60);
      const denied = await fetch(`${base}/sep24/withdraw`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ session, phone: "0551234987", provider: "MTN" }),
      });
      expect(denied.status).toBe(503);
    } finally {
      server.close();
    }
  });

  it("renders the withdraw form for a withdrawal transaction", async () => {
    const { createAnchorServer } = await import("./server.js");
    const { signJwt } = await import("./jwt.js");
    const server = createAnchorServer({
      ...deps({ status: "ongoing", amount: 0 }).d,
      platform: {
        getTransaction: async () => ({ id: "t1", sep: "24", kind: "withdrawal", status: "incomplete", amount_in: { amount: "10.00", asset: "iso4217:GHS" } }),
        rpc: async () => ({}),
      } as never,
      treasury: memoryTreasury(0n),
      distributionAccount: "GDIST",
      publicUrl: "http://localhost",
      interactiveJwtSecret: SECRET,
      callbackSecret: SECRET,
      sessionSecret: SECRET,
      paystackSecret: "sk_test_x",
      testMode: true,
      withdrawEnabled: true,
      networkLabel: "Testnet",
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    try {
      const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
      const token = signJwt(SECRET, { aud: "sep24_interactive", jti: "t1" }, 60);
      const page = await fetch(`${base}/sep24/interactive?transaction_id=t1&token=${token}`);
      const html = await page.text();
      expect(page.status).toBe(200);
      expect(html).toContain("Withdraw to mobile money");
      expect(html).not.toContain("Only deposits are handled on this page.");
    } finally {
      server.close();
    }
  });

  it("asks the wallet to pay the distribution account and does not burn yet", async () => {
    const { createAnchorServer } = await import("./server.js");
    const { signJwt } = await import("./jwt.js");
    const rpc: { method: string; params: Record<string, unknown> }[] = [];
    let burns = 0;
    const treasury = memoryTreasury(0n);
    treasury.burn = async () => {
      burns += 1;
      return "burn-hash";
    };
    const server = createAnchorServer({
      ...deps({ status: "ongoing", amount: 0 }).d,
      platform: {
        getTransaction: async () => ({ id: "8f8097ab-c781-4118-8d71-46ff996acdfd", sep: "24", kind: "withdrawal", status: "incomplete", amount_in: { amount: "10.00", asset: "iso4217:GHS" } }),
        rpc: async (method: string, params: Record<string, unknown>) => {
          rpc.push({ method, params });
          return {};
        },
      } as never,
      treasury,
      distributionAccount: "GAW4MWNVDXN3ENUO2BIQSHHRGI3ZGIHMD6N7FDGKBDHFOXJ6DRPTXK7X",
      publicUrl: "http://localhost",
      interactiveJwtSecret: SECRET,
      callbackSecret: SECRET,
      sessionSecret: SECRET,
      paystackSecret: "sk_test_x",
      testMode: true,
      withdrawEnabled: true,
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    try {
      const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
      const session = signJwt(SECRET, { sub: "8f8097ab-c781-4118-8d71-46ff996acdfd", aud: "kwanpass-sep24-session" }, 60);
      const checked = await fetch(`${base}/callbacks/customer`, {
        method: "PUT",
        headers: { authorization: `Bearer ${signJwt(SECRET, { aud: "callback_api" }, 60)}`, "content-type": "application/json" },
        body: JSON.stringify({ type: "rider", mobile_number: "0551234987", id_number: "GHA-000000001-0" }),
      });
      expect(checked.status).toBe(200);
      const res = await fetch(`${base}/sep24/withdraw`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ session, phone: "0551234987", provider: "MTN" }),
      });
      const body = (await res.json()) as { memo?: string; message?: string; destination_account?: string };
      expect(res.status).toBe(200);
      expect(burns).toBe(0);
      expect(rpc).toHaveLength(1);
      expect(rpc[0]?.method).toBe("request_onchain_funds");
      expect(rpc[0]?.params).toMatchObject({
        transaction_id: "8f8097ab-c781-4118-8d71-46ff996acdfd",
        amount_in: { amount: "10.00", asset: "stellar:KGHS:G" },
        amount_out: { amount: "10.00", asset: "iso4217:GHS" },
        fee_details: { total: "0", asset: "stellar:KGHS:G" },
        destination_account: "GAW4MWNVDXN3ENUO2BIQSHHRGI3ZGIHMD6N7FDGKBDHFOXJ6DRPTXK7X",
        memo_type: "id",
      });
      expect(rpc[0]?.params.memo).toBe(body.memo);
      expect(String(body.message)).toMatch(/wallet/i);
      expect(body.destination_account).toBe("GAW4MWNVDXN3ENUO2BIQSHHRGI3ZGIHMD6N7FDGKBDHFOXJ6DRPTXK7X");
    } finally {
      server.close();
    }
  });
});
