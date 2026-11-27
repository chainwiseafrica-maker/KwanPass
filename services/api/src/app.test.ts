import { DatabaseSync } from "node:sqlite";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { clientAddress, createApp, type Sep24Port } from "./app.js";
import type { ChainPort } from "./chain.js";
import type { DemoPolicy } from "./demo.js";
import { signBody } from "./hmac.js";
import { PaymentStore } from "./store.js";

const SECRET = "test-webhook-secret";
const NOW = 1_700_000_000_000;
const HASH = "ab".repeat(32);

function harness(options?: {
  sep24?: Sep24Port | null;
  topUpDelayMs?: number;
  demo?: DemoPolicy | null;
  poolBalance?: bigint;
  poolBalanceError?: boolean;
  allowedOrigins?: string[];
  rateLimitPerMinute?: number;
}) {
  const store = new PaymentStore(new DatabaseSync(":memory:"));
  const calls = { topUp: 0, withdraw: 0 };
  const chain: ChainPort = {
    async topUp() {
      calls.topUp += 1;
      if (options?.topUpDelayMs) await new Promise((resolve) => setTimeout(resolve, options.topUpDelayMs));
      return { hash: HASH };
    },
    async pending() {
      return 21_060_0000n;
    },
    async withdraw(role, amount) {
      calls.withdraw += 1;
      return { hash: HASH, amount, recipient: role === "driver" ? "GDRIVER" : "GOPERATOR" };
    },
  };
  if (options?.poolBalance !== undefined || options?.poolBalanceError) {
    chain.poolBalance = async () => {
      if (options.poolBalanceError) throw new Error("horizon down");
      return options.poolBalance ?? 0n;
    };
  }
  const server = createApp({
    store,
    chain,
    webhookSecret: SECRET,
    publicBaseUrl: "http://127.0.0.1:8788",
    now: () => NOW,
    sep24: options?.sep24,
    rateLimitPerMinute: options?.rateLimitPerMinute ?? 0,
    log: () => undefined,
    demo: options?.demo,
    allowedOrigins: options?.allowedOrigins,
  });
  return { server, store, calls };
}

let idemSeq = 0;

async function postSigned(
  server: ReturnType<typeof createApp>,
  path: string,
  body: unknown,
  timestamp = Math.floor(NOW / 1000),
  key?: string,
) {
  const raw = JSON.stringify(body);
  const stamped = signed(raw, timestamp);
  const idem = key ?? `testkey${String(++idemSeq).padStart(8, "0")}`;
  return request(server)
    .post(path)
    .set("content-type", "application/json")
    .set("x-kwanpass-timestamp", stamped.timestamp)
    .set("x-kwanpass-signature", stamped.signature)
    .set("idempotency-key", idem)
    .send(raw);
}

async function initiate(server: ReturnType<typeof createApp>) {
  const response = await postSigned(server, "/api/topup/initiate", { card: "1001", amount: "20", method: "momo" });
  expect(response.status).toBe(201);
  return response.body as {
    payment_ref: string;
    amount: string;
    confirmation_url: string;
    sandbox: boolean;
    status: string;
  };
}

function signed(raw: string, timestamp = Math.floor(NOW / 1000)) {
  return {
    raw,
    timestamp: String(timestamp),
    signature: signBody(SECRET, String(timestamp), raw),
  };
}

afterEach(() => {
  // servers are closed per test
});

describe("payments", () => {
  it("credits a valid webhook once and ignores replays", async () => {
    const { server, calls, store } = harness();
    try {
      const created = await initiate(server);
      expect(created.status).toBe("pending");
      expect(created.sandbox).toBe(true);
      expect(created.confirmation_url).toContain(`/sandbox/pay/${created.payment_ref}`);
      const raw = JSON.stringify({
        payment_ref: created.payment_ref,
        card: "1001",
        amount: created.amount,
        method: "momo",
        status: "approved",
      });
      const first = signed(raw);
      const results = [];
      for (let attempt = 0; attempt < 3; attempt += 1) {
        results.push(
          await request(server)
            .post("/api/webhooks/payment")
            .set("content-type", "application/json")
            .set("x-kwanpass-timestamp", first.timestamp)
            .set("x-kwanpass-signature", first.signature)
            .send(first.raw),
        );
      }
      expect(results.map((item) => item.status)).toEqual([200, 200, 200]);
      expect(results[0]?.body.replay).toBe(false);
      expect(results[1]?.body.replay).toBe(true);
      expect(results[2]?.body.replay).toBe(true);
      expect(results.every((item) => item.body.tx_hash === HASH)).toBe(true);
      expect(calls.topUp).toBe(1);
      expect(store.getPayment(created.payment_ref)?.status).toBe("credited");

      const status = await request(server).get(`/api/payments/${created.payment_ref}`);
      expect(status.status).toBe(200);
      expect(status.body.tx_hash).toBe(HASH);
      expect(status.body.status).toBe("credited");
    } finally {
      server.close();
      store.close();
    }
  });

  it("rejects an invalid signature and does not touch the chain", async () => {
    const { server, calls, store } = harness();
    try {
      const created = await initiate(server);
      const raw = JSON.stringify({
        payment_ref: created.payment_ref,
        card: "1001",
        amount: created.amount,
        method: "momo",
        status: "approved",
      });
      const stamped = signed(raw);
      const response = await request(server)
        .post("/api/webhooks/payment")
        .set("content-type", "application/json")
        .set("x-kwanpass-timestamp", stamped.timestamp)
        .set("x-kwanpass-signature", "0".repeat(64))
        .send(raw);
      expect(response.status).toBe(401);
      expect(calls.topUp).toBe(0);
      expect(store.getPayment(created.payment_ref)?.status).toBe("pending");
    } finally {
      server.close();
      store.close();
    }
  });

  it("rejects a stale timestamp", async () => {
    const { server, calls, store } = harness();
    try {
      const created = await initiate(server);
      const raw = JSON.stringify({
        payment_ref: created.payment_ref,
        card: "1001",
        amount: created.amount,
        method: "momo",
        status: "approved",
      });
      const stale = signed(raw, Math.floor(NOW / 1000) - 301);
      const response = await request(server)
        .post("/api/webhooks/payment")
        .set("content-type", "application/json")
        .set("x-kwanpass-timestamp", stale.timestamp)
        .set("x-kwanpass-signature", stale.signature)
        .send(raw);
      expect(response.status).toBe(401);
      expect(response.body.error).toMatch(/stale/i);
      expect(calls.topUp).toBe(0);
    } finally {
      server.close();
      store.close();
    }
  });

  it("lets concurrent duplicate webhooks credit once", async () => {
    const { server, calls, store } = harness({ topUpDelayMs: 40 });
    try {
      const created = await initiate(server);
      const raw = JSON.stringify({
        payment_ref: created.payment_ref,
        card: "1001",
        amount: created.amount,
        method: "momo",
        status: "approved",
      });
      const stamped = signed(raw);
      const responses = await Promise.all(
        Array.from({ length: 5 }, () =>
          request(server)
            .post("/api/webhooks/payment")
            .set("content-type", "application/json")
            .set("x-kwanpass-timestamp", stamped.timestamp)
            .set("x-kwanpass-signature", stamped.signature)
            .send(raw),
        ),
      );
      expect(responses.every((item) => item.status === 200)).toBe(true);
      expect(new Set(responses.map((item) => item.body.tx_hash))).toEqual(new Set([HASH]));
      expect(calls.topUp).toBe(1);
    } finally {
      server.close();
      store.close();
    }
  });

  it("validates cash-out and records one withdraw", async () => {
    const { server, calls, store } = harness();
    try {
      const unsigned = await request(server).post("/api/cashout").send({ role: "driver", phone: "0244123456" });
      const missing = await postSigned(server, "/api/cashout", { role: "driver" });
      const badRole = await postSigned(server, "/api/cashout", { role: "admin", phone: "0244123456" });
      const badPhone = await postSigned(server, "/api/cashout", { role: "driver", phone: "123" });
      expect(unsigned.status).toBe(401);
      expect(missing.status).toBe(400);
      expect(badRole.status).toBe(400);
      expect(badPhone.status).toBe(400);
      expect(calls.withdraw).toBe(0);

      const over = await postSigned(server, "/api/cashout", { role: "driver", phone: "0244123456", amount: "30.00" });
      const partial = await postSigned(server, "/api/cashout", { role: "driver", phone: "0244123456", amount: "1.00" });
      expect(over.status).toBe(400);
      expect(over.body.error).toMatch(/above the pending balance/);
      expect(partial.status).toBe(200);
      expect(partial.body.amount).toBe("10000000");
      expect(calls.withdraw).toBe(1);

      const ok = await postSigned(server, "/api/cashout", { role: "driver", phone: "0244123456", amount: "21.06" });
      expect(ok.status).toBe(200);
      expect(ok.body.sandbox).toBe(true);
      expect(ok.body.tx_hash).toBe(HASH);
      expect(ok.body.payout_ref).toMatch(/^po_[a-f0-9]{24}$/);
      expect(ok.body.receipt.network).toBe("MTN MoMo TEST");
      expect(ok.body.amount).toBe("210600000");
      expect(calls.withdraw).toBe(2);
    } finally {
      server.close();
      store.close();
    }
  });

  it("falls back to the sandbox when SEP-24 cannot start", async () => {
    const sep24: Sep24Port = {
      async start() {
        return { error: "The anchor does not take KGHS deposits." };
      },
    };
    const { server, store } = harness({ sep24 });
    try {
      const created = await initiate(server);
      expect(created.sandbox).toBe(true);
      expect(created.confirmation_url).toContain("/sandbox/pay/");
    } finally {
      server.close();
      store.close();
    }
  });

  it("returns a SEP-24 URL when the anchor starts a deposit", async () => {
    const sep24: Sep24Port = {
      async start() {
        return { url: "https://anchor.example/sep24/interactive/1" };
      },
    };
    const { server, store } = harness({ sep24 });
    try {
      const created = await initiate(server);
      expect(created.sandbox).toBe(false);
      expect(created.confirmation_url).toBe("https://anchor.example/sep24/interactive/1");
    } finally {
      server.close();
      store.close();
    }
  });

  it("rejects top-up and cash-out calls that are not signed", async () => {
    const { server, calls, store } = harness();
    try {
      const open = await request(server).post("/api/topup/initiate").send({ card: "1001", amount: "20", method: "momo" });
      expect(open.status).toBe(401);
      expect(calls.topUp).toBe(0);
      const stale = await postSigned(server, "/api/topup/initiate", { card: "1001", amount: "20", method: "momo" }, Math.floor(NOW / 1000) - 301);
      expect(stale.status).toBe(401);
      expect(store.getPayment("kp_" + "ab".repeat(12))).toBeNull();
    } finally {
      server.close();
      store.close();
    }
  });

  it("answers health", async () => {
    const { server, store } = harness();
    try {
      const response = await request(server).get("/api/health");
      expect(response.status).toBe(200);
      expect(response.body.ok).toBe(true);
      expect(response.body.network).toBe("testnet");
      expect(response.body.signer).toBe("ready");
    } finally {
      server.close();
      store.close();
    }
  });

  it("allows the app origin and refuses any other origin", async () => {
    const { server, store } = harness();
    try {
      const allowed = await request(server).get("/api/health").set("Origin", "http://127.0.0.1:5173");
      expect(allowed.headers["access-control-allow-origin"]).toBe("http://127.0.0.1:5173");
      const preflight = await request(server).options("/api/webhooks/payment").set("Origin", "http://127.0.0.1:5173");
      expect(preflight.status).toBe(204);
      expect(preflight.headers["access-control-allow-origin"]).toBe("http://127.0.0.1:5173");
      const blocked = await request(server).get("/api/health").set("Origin", "https://evil.example");
      expect(blocked.headers["access-control-allow-origin"]).toBeUndefined();
      const renderHost = harness({ allowedOrigins: ["kwanpass-web.onrender.com"] });
      try {
        const hosted = await request(renderHost.server).get("/api/health").set("Origin", "https://kwanpass-web.onrender.com");
        expect(hosted.headers["access-control-allow-origin"]).toBe("https://kwanpass-web.onrender.com");
      } finally {
        renderHost.server.close();
        renderHost.store.close();
      }
    } finally {
      server.close();
      store.close();
    }
  });

  it("rate limits repeated posts", async () => {
    const store = new PaymentStore(new DatabaseSync(":memory:"));
    const server = createApp({
      store,
      chain: {
        async topUp() { return { hash: HASH }; },
        async pending() { return 1n; },
        async withdraw(_role, amount) { return { hash: HASH, amount, recipient: "G" }; },
      },
      webhookSecret: SECRET,
      publicBaseUrl: "http://127.0.0.1:8788",
      now: () => NOW,
      rateLimitPerMinute: 2,
      log: () => undefined,
    });
    try {
      const first = await postSigned(server, "/api/topup/initiate", { card: "nope", amount: "1", method: "momo" });
      const second = await postSigned(server, "/api/topup/initiate", { card: "nope", amount: "1", method: "momo" });
      const third = await postSigned(server, "/api/topup/initiate", { card: "nope", amount: "1", method: "momo" });
      expect(first.status).toBe(400);
      expect(second.status).toBe(400);
      expect(third.status).toBe(429);
    } finally {
      server.close();
      store.close();
    }
  });

  it("records a decline once and does not credit", async () => {
    const { server, calls, store } = harness();
    try {
      const created = await initiate(server);
      const raw = JSON.stringify({
        payment_ref: created.payment_ref,
        card: "1001",
        amount: created.amount,
        method: "momo",
        status: "declined",
      });
      const stamped = signed(raw);
      const first = await request(server)
        .post("/api/webhooks/payment")
        .set("x-kwanpass-timestamp", stamped.timestamp)
        .set("x-kwanpass-signature", stamped.signature)
        .send(raw);
      const second = await request(server)
        .post("/api/webhooks/payment")
        .set("x-kwanpass-timestamp", stamped.timestamp)
        .set("x-kwanpass-signature", stamped.signature)
        .send(raw);
      expect(first.status).toBe(200);
      expect(first.body.status).toBe("failed");
      expect(first.body.replay).toBe(false);
      expect(second.body.replay).toBe(true);
      expect(calls.topUp).toBe(0);
      expect(store.getPayment(created.payment_ref)?.status).toBe("failed");
    } finally {
      server.close();
      store.close();
    }
  });

  it("caps demo top-ups per request, per card, and per day", async () => {
    const { server, calls, store } = harness({
      demo: {
        maxTopUp: 1_000_000_000n,
        cardDaily: 1_000_000_000n,
        globalDaily: 1_500_000_000n,
        poolReserve: 0n,
      },
    });
    try {
      const over = await postSigned(server, "/api/topup/initiate", { card: "1001", amount: "101", method: "momo" });
      expect(over.status).toBe(400);
      expect(over.body.error).toMatch(/100\.00 KGHS/);
      expect(calls.topUp).toBe(0);
      const first = await postSigned(server, "/api/topup/initiate", { card: "1001", amount: "100", method: "momo" });
      expect(first.status).toBe(201);
      const sameCard = await postSigned(server, "/api/topup/initiate", { card: "1001", amount: "20", method: "momo" });
      expect(sameCard.status).toBe(429);
      const otherCard = await postSigned(server, "/api/topup/initiate", { card: "1002", amount: "100", method: "momo" });
      expect(otherCard.status).toBe(429);
      const health = await request(server).get("/api/health");
      expect(health.body.demo).toBe(true);
      expect(health.body.network).toBe("testnet");
      expect(health.body.maxTopUp).toBe("100.00");
    } finally {
      server.close();
      store.close();
    }
  });

  it("keeps the pool reserve and fails closed when the balance cannot be read", async () => {
    const demo: DemoPolicy = {
      maxTopUp: 1_000_000_000n,
      cardDaily: 10_000_000_000n,
      globalDaily: 10_000_000_000n,
      poolReserve: 1_000_000_000n,
    };
    const blocked = harness({ demo, poolBalance: 1_050_000_000n });
    try {
      const denied = await postSigned(blocked.server, "/api/topup/initiate", { card: "1001", amount: "100", method: "momo" });
      expect(denied.status).toBe(400);
      expect(denied.body.error).toMatch(/reserve/);
      expect(blocked.calls.topUp).toBe(0);
      const allowed = await postSigned(blocked.server, "/api/topup/initiate", { card: "1001", amount: "5", method: "momo" });
      expect(allowed.status).toBe(201);
    } finally {
      blocked.server.close();
      blocked.store.close();
    }

    const unread = harness({ demo, poolBalanceError: true });
    try {
      const response = await postSigned(unread.server, "/api/topup/initiate", { card: "1001", amount: "5", method: "momo" });
      expect(response.status).toBe(503);
      expect(unread.calls.topUp).toBe(0);
    } finally {
      unread.server.close();
      unread.store.close();
    }
  });

  it("rejects a demo top-up outside cards 1001 to 1040", async () => {
    const { server, calls, store } = harness({
      demo: { maxTopUp: 1_000_000_000n, cardDaily: 2_000_000_000n, globalDaily: 4_000_000_000n, poolReserve: 0n },
    });
    try {
      const foreign = await postSigned(server, "/api/topup/initiate", { card: "9999", amount: "1", method: "momo" });
      expect(foreign.status).toBe(403);
      expect(foreign.body.error).toMatch(/public demo range/);
      expect(calls.topUp).toBe(0);
    } finally {
      server.close();
      store.close();
    }
  });

  it("replays a top-up with the payment's current status", async () => {
    const { server, store } = harness();
    try {
      const first = await postSigned(server, "/api/topup/initiate", { card: "1001", amount: "20", method: "momo" }, undefined, "statuskey01");
      expect(first.body.status).toBe("pending");
      store.markCredited(first.body.payment_ref, HASH, NOW);
      const again = await postSigned(server, "/api/topup/initiate", { card: "1001", amount: "20", method: "momo" }, undefined, "statuskey01");
      expect(again.body.replay).toBe(true);
      expect(again.body.status).toBe("credited");
      expect(again.body.tx_hash).toBe(HASH);
    } finally {
      server.close();
      store.close();
    }
  });

  it("replays top-up and cash-out from the idempotency key", async () => {
    const { server, calls, store } = harness();
    try {
      const first = await postSigned(server, "/api/topup/initiate", { card: "1001", amount: "20", method: "momo" }, undefined, "topupkey01");
      const again = await postSigned(server, "/api/topup/initiate", { card: "1001", amount: "20", method: "momo" }, undefined, "topupkey01");
      const clash = await postSigned(server, "/api/topup/initiate", { card: "1001", amount: "30", method: "momo" }, undefined, "topupkey01");
      expect(first.status).toBe(201);
      expect(again.status).toBe(201);
      expect(again.body.replay).toBe(true);
      expect(again.body.payment_ref).toBe(first.body.payment_ref);
      expect(clash.status).toBe(409);
      const missing = await request(server)
        .post("/api/cashout")
        .set("content-type", "application/json")
        .set("x-kwanpass-timestamp", String(Math.floor(NOW / 1000)))
        .set("x-kwanpass-signature", signBody(SECRET, String(Math.floor(NOW / 1000)), JSON.stringify({ role: "driver", phone: "0244123456" })))
        .send({ role: "driver", phone: "0244123456" });
      expect(missing.status).toBe(400);
      const paid = await postSigned(server, "/api/cashout", { role: "driver", phone: "0244123456", amount: "21.06" }, undefined, "cashkey001");
      const paidAgain = await postSigned(server, "/api/cashout", { role: "driver", phone: "0244123456", amount: "21.06" }, undefined, "cashkey001");
      expect(paid.status).toBe(200);
      expect(paidAgain.status).toBe(200);
      expect(paidAgain.body.replay).toBe(true);
      expect(paidAgain.body.payout_ref).toBe(paid.body.payout_ref);
      expect(calls.withdraw).toBe(1);
    } finally {
      server.close();
      store.close();
    }
  });

  it("keys the rate limit on the right-most forwarded hop", async () => {
    expect(clientAddress("1.1.1.1, 10.0.0.8", "127.0.0.1")).toBe("10.0.0.8");
    expect(clientAddress("spoofed, 10.0.0.9", "127.0.0.1")).toBe("10.0.0.9");
    const { server, store } = harness({ rateLimitPerMinute: 1 });
    try {
      const first = await request(server).post("/api/nope").set("x-forwarded-for", "1.1.1.1, 10.0.0.8").send({});
      const spoofed = await request(server).post("/api/nope").set("x-forwarded-for", "8.8.8.8, 10.0.0.8").send({});
      const other = await request(server).post("/api/nope").set("x-forwarded-for", "1.1.1.1, 10.0.0.9").send({});
      expect(first.status).not.toBe(429);
      expect(spoofed.status).toBe(429);
      expect(other.status).not.toBe(429);
    } finally {
      server.close();
      store.close();
    }
  });

  it("sends security headers and lets the web app frame the sandbox page", async () => {
    const { server, store } = harness({ allowedOrigins: ["http://127.0.0.1:5173"] });
    try {
      const health = await request(server).get("/api/health");
      expect(health.headers["x-frame-options"]).toBe("DENY");
      expect(health.headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
      expect(String(health.headers["content-security-policy"])).toMatch(/frame-ancestors 'none'/);
      const created = await initiate(server);
      const page = await request(server).get(new URL(created.confirmation_url).pathname);
      expect(page.headers["x-frame-options"]).toBeUndefined();
      expect(String(page.headers["content-security-policy"])).toMatch(/frame-ancestors http:\/\/127\.0\.0\.1:5173/);
    } finally {
      server.close();
      store.close();
    }
  });
});
