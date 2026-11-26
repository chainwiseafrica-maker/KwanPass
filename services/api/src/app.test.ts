import { DatabaseSync } from "node:sqlite";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { createApp, type Sep24Port } from "./app.js";
import type { ChainPort } from "./chain.js";
import { signBody } from "./hmac.js";
import { PaymentStore } from "./store.js";

const SECRET = "test-webhook-secret";
const NOW = 1_700_000_000_000;
const HASH = "ab".repeat(32);

function harness(options?: { sep24?: Sep24Port | null; topUpDelayMs?: number }) {
  const store = new PaymentStore(new DatabaseSync(":memory:"));
  const calls = { topUp: 0, withdraw: 0 };
  const chain: ChainPort = {
    async topUp() {
      calls.topUp += 1;
      if (options?.topUpDelayMs) await new Promise((resolve) => setTimeout(resolve, options.topUpDelayMs));
      return { hash: HASH };
    },
    async withdraw(role) {
      calls.withdraw += 1;
      return { hash: HASH, amount: 21_060_0000n, recipient: role === "driver" ? "GDRIVER" : "GOPERATOR" };
    },
  };
  const server = createApp({
    store,
    chain,
    webhookSecret: SECRET,
    publicBaseUrl: "http://127.0.0.1:8788",
    now: () => NOW,
    sep24: options?.sep24,
    rateLimitPerMinute: 0,
    log: () => undefined,
  });
  return { server, store, calls };
}

async function initiate(server: ReturnType<typeof createApp>) {
  const response = await request(server)
    .post("/api/topup/initiate")
    .send({ card: "1001", amount: "20", method: "momo" });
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
      const missing = await request(server).post("/api/cashout").send({ role: "driver" });
      const badRole = await request(server).post("/api/cashout").send({ role: "admin", phone: "0244123456" });
      const badPhone = await request(server).post("/api/cashout").send({ role: "driver", phone: "123" });
      expect(missing.status).toBe(400);
      expect(badRole.status).toBe(400);
      expect(badPhone.status).toBe(400);
      expect(calls.withdraw).toBe(0);

      const ok = await request(server).post("/api/cashout").send({ role: "driver", phone: "0244123456" });
      expect(ok.status).toBe(200);
      expect(ok.body.sandbox).toBe(true);
      expect(ok.body.tx_hash).toBe(HASH);
      expect(ok.body.payout_ref).toMatch(/^po_[a-f0-9]{24}$/);
      expect(ok.body.receipt.network).toBe("MTN MoMo TEST");
      expect(calls.withdraw).toBe(1);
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

  it("answers health", async () => {
    const { server, store } = harness();
    try {
      const response = await request(server).get("/api/health");
      expect(response.status).toBe(200);
      expect(response.body.ok).toBe(true);
      expect(response.body.network).toBe("testnet");
    } finally {
      server.close();
      store.close();
    }
  });
});
