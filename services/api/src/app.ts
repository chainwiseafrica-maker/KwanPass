import { createHash, randomBytes } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { explainError, formatGhs, parseCardId, parseGhs } from "@kwanpass/clients";
import { z } from "zod";
import { cashoutAmountError } from "./cashout.js";
import { ApiError } from "./errors.js";
import { verifySignature, signBody } from "./hmac.js";
import { stdoutLog, type Logger } from "./log.js";
import {
  sandboxPage,
  testCardToken,
  validCvv,
  validExpiry,
  validMomoPhone,
  validTestPan,
} from "./sandbox.js";
import type { ChainPort } from "./chain.js";
import { utcDayStart, type DemoPolicy } from "./demo.js";
import type { PaymentRow, PaymentStore } from "./store.js";

const MAX_TOPUP = 100_000_000_000n;
const phonePattern = /^0\d{9}$/;
const stellarSeed = /S[A-Z2-7]{55}/g;
export const DEFAULT_ORIGINS = ["http://127.0.0.1:5173", "http://localhost:5173", "http://127.0.0.1:4173"];

const initiateSchema = z.object({
  card: z.union([z.string(), z.number()]),
  amount: z.union([z.string(), z.number()]),
  method: z.enum(["momo", "card"], { message: "Choose momo or card." }),
});

const webhookSchema = z.object({
  payment_ref: z.string().regex(/^kp_[a-f0-9]{24}$/, "Unknown payment reference."),
  card: z.union([z.string(), z.number()]),
  amount: z.union([z.string(), z.number()]),
  method: z.enum(["momo", "card"]),
  status: z.enum(["approved", "declined"]),
});

const cashoutSchema = z.object({
  role: z.enum(["driver", "operator"], { message: "Choose driver or operator." }),
  phone: z.string().regex(phonePattern, "Enter a 10-digit Ghana phone number."),
  amount: z.string().regex(/^\d+(?:\.\d{1,7})?$/, "Enter an amount like 5.00"),
});

export interface Sep24Port {
  start(input: { paymentRef: string; amount: string }): Promise<{ url: string } | { error: string }>;
}

export interface AppDeps {
  store: PaymentStore;
  chain: ChainPort;
  webhookSecret: string;
  publicBaseUrl: string;
  now?: () => number;
  sep24?: Sep24Port | null;
  rateLimitPerMinute?: number;
  log?: Logger;
  allowedOrigins?: string[];
  signerReady?: boolean;
  demo?: DemoPolicy | null;
}

interface WebhookResult {
  ok: true;
  replay: boolean;
  status: string;
  payment_ref: string;
  tx_hash: string | null;
}

export function createApp(deps: AppDeps): Server {
  const now = deps.now ?? Date.now;
  const log = deps.log ?? stdoutLog;
  const limit = deps.rateLimitPerMinute ?? 0;
  const origins = new Set(
    (deps.allowedOrigins ?? DEFAULT_ORIGINS).map((item) => normalizeOrigin(item)).filter((item) => item.length > 0),
  );
  const hits = new Map<string, number[]>();
  const inflight = new Map<string, Promise<WebhookResult>>();

  function allow(ip: string): boolean {
    if (limit <= 0) return true;
    const stamp = now();
    if (hits.size > 200) {
      for (const [key, stamps] of hits) {
        const recent = stamps.filter((item) => stamp - item < 60_000);
        if (recent.length === 0) hits.delete(key);
        else hits.set(key, recent);
      }
    }
    const recent = (hits.get(ip) ?? []).filter((item) => stamp - item < 60_000);
    if (recent.length >= limit) {
      hits.set(ip, recent);
      return false;
    }
    recent.push(stamp);
    hits.set(ip, recent);
    return true;
  }

  function cors(req: IncomingMessage): Record<string, string> {
    const origin = header(req, "origin");
    const normalized = origin ? normalizeOrigin(origin) : "";
    if (!normalized || !origins.has(normalized)) return {};
    return {
      "access-control-allow-origin": normalized,
      vary: "Origin",
      "access-control-allow-methods": "GET, POST, OPTIONS",
      "access-control-allow-headers": "content-type, x-kwanpass-timestamp, x-kwanpass-signature, idempotency-key",
      "access-control-max-age": "600",
    };
  }

  const idempotencyPattern = /^[A-Za-z0-9][A-Za-z0-9._:-]{7,127}$/;

  async function withIdempotency(
    req: IncomingMessage,
    scope: string,
    raw: string,
    run: () => Promise<{ status: number; body: Record<string, unknown> }>,
  ): Promise<{ status: number; body: Record<string, unknown> }> {
    const provided = (header(req, "idempotency-key") || header(req, "x-idempotency-key") || "").trim();
    if (!provided) throw new ApiError(400, "Send an Idempotency-Key header so a retry cannot run twice.");
    if (!idempotencyPattern.test(provided)) throw new ApiError(400, "The Idempotency-Key header is not valid.");
    const hash = createHash("sha256").update(`${scope}\n${raw}`).digest("hex");
    const begun = deps.store.beginIdempotency(provided, scope, hash, now());
    if (begun.kind === "conflict") {
      throw new ApiError(409, "That Idempotency-Key was already used for a different request.");
    }
    if (begun.kind === "busy") throw new ApiError(409, "That request is already running.");
    if (begun.kind === "done") {
      const stored = JSON.parse(begun.body) as Record<string, unknown>;
      if (scope === "topup" && typeof stored.payment_ref === "string") {
        const row = deps.store.getPayment(stored.payment_ref);
        if (row) {
          return {
            status: begun.status,
            body: { ...publicPayment(row, deps.publicBaseUrl), confirmation_url: stored.confirmation_url, sandbox: stored.sandbox, replay: true },
          };
        }
      }
      return { status: begun.status, body: { ...stored, replay: true } };
    }
    try {
      const result = await run();
      deps.store.finishIdempotency(provided, result.status, JSON.stringify(result.body));
      return result;
    } catch (error) {
      deps.store.dropIdempotency(provided);
      throw error;
    }
  }

  async function credit(row: PaymentRow): Promise<WebhookResult> {
    try {
      const sent = await deps.chain.topUp(BigInt(row.card), BigInt(row.amount));
      deps.store.markCredited(row.payment_ref, sent.hash, now());
      log("info", "topup.credited", { payment_ref: row.payment_ref, tx_hash: sent.hash, card: row.card });
      return { ok: true, replay: false, status: "credited", payment_ref: row.payment_ref, tx_hash: sent.hash };
    } catch (error) {
      deps.store.markPending(row.payment_ref, now());
      log("error", "topup.failed", { payment_ref: row.payment_ref, card: row.card });
      throw error;
    }
  }

  async function processWebhook(raw: string, timestamp: string | undefined, signature: string | undefined): Promise<WebhookResult> {
    verifySignature(deps.webhookSecret, timestamp, signature, raw, Math.floor(now() / 1000));
    const parsed = webhookSchema.safeParse(readJson(raw));
    if (!parsed.success) throw new ApiError(400, parsed.error.issues[0]?.message ?? "Check the payment payload.");
    const body = parsed.data;
    const card = parseCardId(String(body.card)).toString();
    const amount = String(body.amount).trim();
    if (!/^\d+$/.test(amount)) throw new ApiError(400, "Amount must be an integer number of stroops.");
    const row = deps.store.getPayment(body.payment_ref);
    if (!row) throw new ApiError(404, "Unknown payment reference.");
    if (row.card !== card || row.amount !== amount || row.method !== body.method) {
      throw new ApiError(400, "The payment details do not match the original request.");
    }
    if (body.status === "declined") {
      if (row.status !== "pending") {
        return {
          ok: true,
          replay: true,
          status: row.status,
          payment_ref: row.payment_ref,
          tx_hash: row.tx_hash,
        };
      }
      const marked = deps.store.markFailedIfPending(row.payment_ref, "declined", now());
      if (!marked) {
        const current = deps.store.getPayment(row.payment_ref);
        return {
          ok: true,
          replay: true,
          status: current?.status ?? "processing",
          payment_ref: row.payment_ref,
          tx_hash: current?.tx_hash ?? null,
        };
      }
      return { ok: true, replay: false, status: "failed", payment_ref: row.payment_ref, tx_hash: null };
    }

    const claim = deps.store.claim(row.payment_ref, now());
    if (claim === "missing") throw new ApiError(404, "Unknown payment reference.");
    if (claim === "credited" || claim === "failed") {
      const current = deps.store.getPayment(row.payment_ref);
      return {
        ok: true,
        replay: true,
        status: current?.status ?? claim,
        payment_ref: row.payment_ref,
        tx_hash: current?.tx_hash ?? null,
      };
    }
    if (claim === "processing") {
      const pending = inflight.get(row.payment_ref);
      if (!pending) {
        return { ok: true, replay: true, status: "processing", payment_ref: row.payment_ref, tx_hash: null };
      }
      const result = await pending;
      return { ...result, replay: true };
    }

    const task = credit(deps.store.getPayment(row.payment_ref) ?? row).catch(() => {
      throw new ApiError(502, "The top-up did not confirm. The payment can be retried.");
    });
    inflight.set(row.payment_ref, task);
    try {
      return await task;
    } finally {
      inflight.delete(row.payment_ref);
    }
  }

  return createServer(async (req, res) => {
    const extra = cors(req);
    try {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      const path = url.pathname.replace(/\/$/, "") || "/";
      const method = req.method ?? "GET";
      if (method === "OPTIONS") {
        return send(res, 204, "", "text/plain; charset=utf-8", extra);
      }
      const ip = clientIp(req);
      if (method === "POST" && !allow(ip)) {
        return send(res, 429, { error: "Too many requests. Wait a minute and try again." }, "application/json; charset=utf-8", extra);
      }

      if (method === "GET" && path === "/api/health") {
        return send(res, 200, {
          ok: true,
          service: "kwanpass-api",
          network: "testnet",
          demo: Boolean(deps.demo),
          ...(deps.demo ? { maxTopUp: formatGhs(deps.demo.maxTopUp) } : {}),
          payments: deps.sep24 ? "sep24-or-sandbox" : "sandbox",
          sep24: Boolean(deps.sep24),
          signer: deps.signerReady === false ? "missing" : "ready",
        }, "application/json; charset=utf-8", extra);
      }

      const paymentMatch = /^\/api\/payments\/(kp_[a-f0-9]{24})$/.exec(path);
      if (method === "GET" && paymentMatch) {
        const row = deps.store.getPayment(paymentMatch[1] ?? "");
        if (!row) return send(res, 404, { error: "Unknown payment reference." }, "application/json; charset=utf-8", extra);
        return send(res, 200, publicPayment(row, deps.publicBaseUrl), "application/json; charset=utf-8", extra);
      }

      if (method === "POST" && path === "/api/topup/initiate") {
        const raw = await readBody(req);
        verifySignature(deps.webhookSecret, header(req, "x-kwanpass-timestamp"), header(req, "x-kwanpass-signature"), raw, Math.floor(now() / 1000));
        const parsed = initiateSchema.safeParse(readJson(raw));
        if (!parsed.success) throw new ApiError(400, parsed.error.issues[0]?.message ?? "Check the top-up request.");
        const card = parseCardId(String(parsed.data.card));
        if (deps.demo && (card < 1001n || card > 1040n)) {
          throw new ApiError(403, "That card is outside the public demo range.");
        }
        const amount = parseGhs(String(parsed.data.amount));
        if (amount <= 0n || amount > MAX_TOPUP) throw new ApiError(400, "Enter an amount between 0.0000001 and 10000 KGHS.");
        const outcome = await withIdempotency(req, "topup", raw, async () => {
          if (deps.demo) await enforceDemoTopUp(deps, card.toString(), amount, now);
          const created = now();
          const paymentRef = `kp_${randomBytes(12).toString("hex")}`;
          const row: PaymentRow = {
            payment_ref: paymentRef,
            card: card.toString(),
            amount: amount.toString(),
            method: parsed.data.method,
            status: "pending",
            tx_hash: null,
            created_at: created,
            updated_at: created,
            detail: null,
          };
          deps.store.insertPayment(row);
          let confirmation = `${deps.publicBaseUrl}/sandbox/pay/${paymentRef}`;
          let sandbox = true;
          if (deps.sep24) {
            const started = await deps.sep24.start({ paymentRef, amount: formatGhs(amount) });
            if ("url" in started) {
              confirmation = started.url;
              sandbox = false;
              log("info", "topup.sep24", { payment_ref: paymentRef });
            } else {
              log("warn", "topup.sep24_fallback", { payment_ref: paymentRef, reason: started.error });
            }
          }
          log("info", "topup.initiated", { payment_ref: paymentRef, card: row.card, method: row.method, sandbox });
          return {
            status: 201,
            body: { ...publicPayment(row, deps.publicBaseUrl), confirmation_url: confirmation, sandbox },
          };
        });
        return send(res, outcome.status, outcome.body, "application/json; charset=utf-8", extra);
      }

      if (method === "POST" && path === "/api/webhooks/payment") {
        const raw = await readBody(req);
        const result = await processWebhook(raw, header(req, "x-kwanpass-timestamp"), header(req, "x-kwanpass-signature"));
        return send(res, 200, result, "application/json; charset=utf-8", extra);
      }

      if (method === "POST" && path === "/api/cashout") {
        const raw = await readBody(req);
        verifySignature(deps.webhookSecret, header(req, "x-kwanpass-timestamp"), header(req, "x-kwanpass-signature"), raw, Math.floor(now() / 1000));
        const parsed = cashoutSchema.safeParse(readJson(raw));
        if (!parsed.success) throw new ApiError(400, parsed.error.issues[0]?.message ?? "Check the cash-out request.");
        const outcome = await withIdempotency(req, "cashout", raw, async () => {
          let sent: { hash: string; amount: bigint; recipient: string };
          let pending = 0n;
          try {
            pending = await deps.chain.pending(parsed.data.role);
          } catch (error) {
            const message = error instanceof Error ? error.message : "The pending balance is unavailable.";
            throw new ApiError(502, publicChainError(message));
          }
          const requested = parseGhs(parsed.data.amount);
          const rejected = cashoutAmountError(requested, pending);
          if (rejected) throw new ApiError(400, rejected);
          try {
            sent = await deps.chain.withdraw(parsed.data.role, requested);
          } catch (error) {
            const message = error instanceof Error ? error.message : "Withdraw failed.";
            log("warn", "cashout.rejected", { role: parsed.data.role });
            throw new ApiError(/nothing|reject|auth|balance|configured/i.test(message) ? 400 : 502, publicChainError(message));
          }
          if (sent.amount !== requested) {
            throw new ApiError(502, "The network moved a different amount than the one requested.");
          }
          const payoutRef = `po_${randomBytes(12).toString("hex")}`;
          deps.store.insertPayout({
            payout_ref: payoutRef,
            role: parsed.data.role,
            recipient: sent.recipient,
            phone: parsed.data.phone,
            amount: sent.amount.toString(),
            tx_hash: sent.hash,
            created_at: now(),
          });
          log("info", "cashout.recorded", {
            payout_ref: payoutRef,
            role: parsed.data.role,
            tx_hash: sent.hash,
            phone_last4: parsed.data.phone.slice(-4),
          });
          return {
            status: 200,
            body: {
              ok: true,
              sandbox: true,
              role: parsed.data.role,
              payout_ref: payoutRef,
              phone: parsed.data.phone,
              amount: sent.amount.toString(),
              tx_hash: sent.hash,
              recipient: sent.recipient,
              receipt: {
                title: "Sandbox MoMo payout",
                network: "MTN MoMo TEST",
                reference: payoutRef,
                amount_stroops: sent.amount.toString(),
                tx_hash: sent.hash,
              },
            },
          };
        });
        return send(res, outcome.status, outcome.body, "application/json; charset=utf-8", extra);
      }

      const sandboxMatch = /^\/sandbox\/pay\/(kp_[a-f0-9]{24})$/.exec(path);
      if (sandboxMatch && (method === "GET" || method === "POST")) {
        const ref = sandboxMatch[1] ?? "";
        const row = deps.store.getPayment(ref);
        if (!row) return send(res, 404, sandboxMissing(), "text/html; charset=utf-8", extra, [...origins]);
        if (method === "GET") return send(res, 200, sandboxPage(row, null, null), "text/html; charset=utf-8", extra, [...origins]);
        const form = new URLSearchParams(await readBody(req));
        const action = form.get("action") ?? "approve";
        if (row.method === "card" && action === "tokenize") {
          const pan = (form.get("pan") ?? "").replace(/\s+/g, "");
          const expiry = form.get("expiry") ?? "";
          const cvv = form.get("cvv") ?? "";
          if (!validTestPan(pan) || !validExpiry(expiry) || !validCvv(cvv)) {
            return send(res, 400, sandboxPage(row, "Use test card 4242424242424242, an expiry like 12/30, and a 3-digit code.", null), "text/html; charset=utf-8", extra, [...origins]);
          }
          return send(res, 200, sandboxPage(row, null, testCardToken(row.payment_ref, pan)), "text/html; charset=utf-8", extra, [...origins]);
        }
        if (row.method === "momo" && !validMomoPhone(form.get("phone") ?? "")) {
          return send(res, 400, sandboxPage(row, "Enter an MTN MoMo test number, for example 0244123456.", null), "text/html; charset=utf-8", extra, [...origins]);
        }
        if (row.method === "card" && !(form.get("token") ?? "").startsWith("tok_test_")) {
          return send(res, 400, sandboxPage(row, "Create a test token before approving the charge.", null), "text/html; charset=utf-8", extra, [...origins]);
        }
        const payload = JSON.stringify({
          payment_ref: row.payment_ref,
          card: row.card,
          amount: row.amount,
          method: row.method,
          status: "approved",
        });
        const timestamp = String(Math.floor(now() / 1000));
        const signature = signBody(deps.webhookSecret, timestamp, payload);
        const result = await processWebhook(payload, timestamp, signature);
        const fresh = deps.store.getPayment(ref) ?? row;
        const page = sandboxPage(
          { ...fresh, status: result.status === "credited" ? "credited" : fresh.status, tx_hash: result.tx_hash },
          null,
          null,
        );
        return send(res, 200, page, "text/html; charset=utf-8", extra, [...origins]);
      }

      return send(res, 404, { error: "Not found." }, "application/json; charset=utf-8", extra);
    } catch (error) {
      if (error instanceof ApiError) return send(res, error.status, { error: redact(error.message) }, "application/json; charset=utf-8", extra);
      if (error instanceof SyntaxError) return send(res, 400, { error: "The request was not valid JSON." }, "application/json; charset=utf-8", extra);
      const message = error instanceof Error ? error.message : "The request failed.";
      return send(res, 400, { error: redact(message) }, "application/json; charset=utf-8", extra);
    }
  });
}

async function enforceDemoTopUp(
  deps: AppDeps,
  card: string,
  amount: bigint,
  now: () => number,
): Promise<void> {
  const demo = deps.demo;
  if (!demo) return;
  if (amount > demo.maxTopUp) {
    throw new ApiError(400, `Demo top-up is capped at ${formatGhs(demo.maxTopUp)} KGHS.`);
  }
  const start = utcDayStart(now());
  if (deps.store.openTopUpStroops(start, card) + amount > demo.cardDaily) {
    throw new ApiError(429, `This card has reached the demo top-up limit of ${formatGhs(demo.cardDaily)} KGHS today.`);
  }
  if (deps.store.openTopUpStroops(start) + amount > demo.globalDaily) {
    throw new ApiError(429, `The public demo has reached today's top-up limit of ${formatGhs(demo.globalDaily)} KGHS.`);
  }
  if (demo.poolReserve <= 0n) return;
  if (!deps.chain.poolBalance) throw new ApiError(503, "Demo mode cannot read the pool balance.");
  let balance: bigint;
  try {
    balance = await deps.chain.poolBalance();
  } catch {
    throw new ApiError(503, "Demo mode cannot read the pool balance.");
  }
  if (balance < amount + demo.poolReserve) {
    throw new ApiError(400, "The demo pool reserve would be crossed. Try a smaller top-up later.");
  }
}

function normalizeOrigin(value: string): string {
  const trimmed = value.trim().replace(/\/$/, "");
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

/**
 * The right-most hop is the address the edge proxy appended. Everything to
 * its left was supplied by the client and must not key a limit.
 */
export function clientAddress(forwarded: string | undefined, socket: string | undefined): string {
  if (forwarded) {
    const hops = forwarded
      .split(",")
      .map((hop) => hop.trim())
      .filter((hop) => hop.length > 0);
    const last = hops[hops.length - 1];
    if (last) return last;
  }
  return socket || "local";
}

function clientIp(req: IncomingMessage): string {
  return clientAddress(header(req, "x-forwarded-for"), req.socket.remoteAddress);
}

function redact(message: string): string {
  return message.replace(stellarSeed, "[redacted]");
}

function publicChainError(message: string): string {
  return redact(explainError(new Error(message), "settlement"));
}

function publicPayment(row: PaymentRow, base: string) {
  return {
    payment_ref: row.payment_ref,
    status: row.status,
    card: row.card,
    amount: row.amount,
    method: row.method,
    tx_hash: row.tx_hash,
    sandbox: true,
    confirmation_url: `${base}/sandbox/pay/${row.payment_ref}`,
  };
}

function header(req: IncomingMessage, name: string): string | undefined {
  const value = req.headers[name];
  return Array.isArray(value) ? value[0] : value;
}

function readJson(raw: string): unknown {
  if (!raw.trim()) return {};
  return JSON.parse(raw) as unknown;
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = Buffer.from(chunk);
    size += buf.length;
    if (size > 16_384) throw new ApiError(413, "Request is too large.");
    chunks.push(buf);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function send(
  res: ServerResponse,
  status: number,
  body: unknown,
  type = "application/json; charset=utf-8",
  extra: Record<string, string> = {},
  embedOrigins?: readonly string[],
): void {
  const payload = type.startsWith("application/json") ? JSON.stringify(body) : String(body);
  const ancestors = embedOrigins && embedOrigins.length > 0 ? embedOrigins.join(" ") : "'none'";
  const framed = embedOrigins
    ? {
        "content-security-policy": `default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; frame-ancestors ${ancestors}; base-uri 'none'; form-action 'self'`,
      }
    : {
        "x-frame-options": "DENY",
        "content-security-policy": "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
      };
  res.writeHead(status, {
    "content-type": type,
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "referrer-policy": "strict-origin-when-cross-origin",
    "permissions-policy": "geolocation=(), microphone=(), camera=()",
    ...framed,
    ...extra,
  });
  res.end(payload);
}

function sandboxMissing(): string {
  return `<!doctype html><html><body><p>This payment does not exist.</p></body></html>`;
}
