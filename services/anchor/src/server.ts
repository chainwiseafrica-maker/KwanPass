import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { KycDirectory, parseCustomerBody, reviewCashOut, reviewTopUp, sep12Get, type KycRole } from "@kwanpass/clients";
import { z } from "zod";
import { WITHDRAW_OFF, type Treasury } from "./cash.js";
import { isWithdrawal, withdrawMemo } from "./withdraw.js";
import { newReference, settle, toPesewas, type DepositDeps } from "./deposits.js";
import { hasAudience, signJwt, verifyJwt } from "./jwt.js";
import { depositPage, ICON_SVG, simplePage, withdrawPage } from "./page.js";
import { verifyPaystackSignature } from "./paystack.js";

export interface AnchorServerDeps extends DepositDeps {
  publicUrl: string; // e.g. http://localhost:8092
  interactiveJwtSecret: string; // shared with Anchor Platform
  callbackSecret: string; // AP -> business server JWT
  sessionSecret: string;
  paystackSecret: string;
  testMode: boolean;
  /** stellar.expert base for the success link, e.g. https://stellar.expert/explorer/testnet (default) */
  explorerBase?: string;
  /** Checked before any money is requested from the rider. Unset = no check (tests). */
  canReceive?: (account: string) => Promise<{ ok: true } | { ok: false; reason: string }>;
  /** Checked before Paystack/MoMo capture. Unset = no float check (unit tests without Horizon). */
  floatReady?: (amount: string) => Promise<{ ok: true } | { ok: false; reason: string }>;
  /** Badge label for the Stellar network, e.g. "Testnet". Leave unset on mainnet. */
  networkLabel?: string;
  /** Set only when a Paystack test key and the issuer seed are both configured. */
  withdrawEnabled?: boolean;
  /** Burns KGHS (a payment to the issuer) after the wallet has paid the distribution account. */
  treasury?: Treasury;
  /** Public address that receives the rider's KGHS. DISTRIBUTION_ACCOUNT. */
  distributionAccount?: string;
  /** Test-mode KYC records. Defaults to a memory store for this process. */
  kyc?: KycDirectory;
}

const payBody = z.object({
  session: z.string(),
  amount: z.string().regex(/^\d+(?:\.\d{1,2})?$/, "Enter an amount like 10.00"),
  method: z.enum(["momo", "card", "test_card"]),
  test_card: z.object({ number: z.string(), cvv: z.string(), expiry_month: z.string(), expiry_year: z.string() }).optional(),
  provider: z.enum(["mtn", "vod", "atl"]).optional(),
  phone: z.string().optional(),
  email: z.string().email("Enter a valid email"),
  /** First-time rider check, collected on this page when the gateway record never reached the anchor. */
  mobile_number: z.string().optional(),
  id_number: z.string().optional(),
});
const otpBody = z.object({ session: z.string(), reference: z.string(), otp: z.string().regex(/^\d{4,8}$/) });

async function raw(req: IncomingMessage, limit = 256 * 1024): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let n = 0;
  for await (const c of req) {
    n += (c as Buffer).length;
    if (n > limit) throw Object.assign(new Error("Body too large"), { status: 413 });
    chunks.push(c as Buffer);
  }
  return Buffer.concat(chunks);
}

let archivo: Buffer | undefined;
/** Archivo (variable, latin), served from this origin so the page loads no external font. SIL OFL 1.1. */
function archivoFont(): Buffer {
  return (archivo ??= readFileSync(new URL("./assets/archivo-latin-wght.woff2", import.meta.url)));
}

function json(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
}
function html(res: ServerResponse, status: number, body: string) {
  res.writeHead(status, {
    "content-type": "text/html; charset=utf-8",
    "cache-control": "no-store",
    "content-security-policy": "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src 'self'; connect-src 'self'; form-action 'self'; frame-ancestors *",
  });
  res.end(body);
}

function kycFailure(review: { message: string; code: string; status: string; kycStatus: string; upgrade: boolean }): Error {
  return Object.assign(new Error(review.message), { status: 403, code: review.code, kycStatus: review.kycStatus, sepStatus: review.status, upgrade: review.upgrade });
}

export function createAnchorServer(deps: AnchorServerDeps) {
  const kyc = deps.kyc ?? new KycDirectory();
  const sessionFor = (txId: string) => signJwt(deps.sessionSecret, { sub: txId, aud: "kwanpass-sep24-session" }, 30 * 60);
  const txOfSession = (s: string) => {
    const c = verifyJwt(deps.sessionSecret, s);
    if (c.aud !== "kwanpass-sep24-session" || typeof c.sub !== "string") throw Object.assign(new Error("Invalid session"), { status: 401 });
    return c.sub;
  };

  const pageBase = {
    testMode: deps.testMode,
    explorer: deps.explorerBase ?? "https://stellar.expert/explorer/testnet",
    network: deps.networkLabel,
  };

  async function interactive(url: URL, res: ServerResponse) {
    const token = url.searchParams.get("token") ?? "";
    const txId = url.searchParams.get("transaction_id") ?? "";
    let claims: Record<string, unknown>;
    try {
      claims = verifyJwt(deps.interactiveJwtSecret, token);
    } catch {
      return html(res, 401, simplePage("Link expired", "Start the top-up again from the KwanPass app."));
    }
    if (!hasAudience(claims, "sep24_interactive") || claims.jti !== txId) return html(res, 401, simplePage("Invalid link", "This link does not match the transaction."));
    const tx = await deps.platform.getTransaction(txId);
    if (isWithdrawal(tx.kind)) {
      if (!deps.withdrawEnabled || !deps.treasury) return html(res, 200, simplePage("Cash-out is off", WITHDRAW_OFF));
      const amount = tx.amount_in?.amount ?? tx.amount_expected?.amount ?? "";
      return html(res, 200, withdrawPage({ session: sessionFor(txId), amount, testMode: deps.testMode, network: deps.networkLabel }));
    }
    if (tx.kind !== "deposit") return html(res, 400, simplePage("Not supported", "Only deposits are handled on this page."));
    if (tx.status !== "incomplete" && tx.status !== "pending_user_transfer_start") {
      const row = deps.store.byTransaction(txId);
      const watchState =
        row?.state ??
        (tx.status === "completed" ? "completed" : tx.status === "error" || tx.status === "expired" ? "failed" : "sending");
      return html(
        res,
        200,
        depositPage({
          session: sessionFor(txId),
          amount: row?.amount ?? tx.amount_in?.amount ?? tx.amount_expected?.amount ?? "",
          card: tx.memo ?? "",
          resume: true,
          watch: {
            reference: row?.reference ?? "",
            state: watchState,
            detail: row?.state === "failed" ? (row.detail ?? "") : "",
            stellar_tx: row?.stellar_tx ?? "",
            support: row?.reference || txId,
          },
          ...pageBase,
        }),
      );
    }
    return html(
      res,
      200,
      depositPage({
        session: sessionFor(txId),
        amount: tx.amount_expected?.amount ?? "10.00",
        card: tx.memo ?? "",
        needsKyc: needsRiderCheck(tx.memo),
        ...pageBase,
      }),
    );
  }

  function needsRiderCheck(memo: string | undefined): boolean {
    const holder = kyc.find({ memo, role: "rider" });
    return !holder || holder.status !== "ACCEPTED" || holder.tier === "none";
  }

  async function pay(body: z.infer<typeof payBody>) {
    const txId = txOfSession(body.session);
    const tx = await deps.platform.getTransaction(txId);
    const amount = Number(body.amount).toFixed(2);
    if (Number(amount) < 1 || Number(amount) > 1000) throw Object.assign(new Error("Amount must be between GHS 1 and GHS 1,000"), { status: 400 });
    let holder = kyc.find({ memo: tx.memo, role: "rider" });
    if ((!holder || holder.status !== "ACCEPTED") && (body.mobile_number || body.id_number)) {
      const decided = kyc.put({
        type: "rider",
        memo: tx.memo ?? "",
        mobile_number: body.mobile_number,
        id_number: body.id_number,
        id: holder?.id ?? randomUUID(),
      });
      if (decided.httpStatus !== 200 || !decided.customer) {
        throw Object.assign(new Error(decided.body.message ?? "Check needed before you add money."), {
          status: decided.httpStatus === 200 ? 400 : decided.httpStatus,
          code: "verification_needed",
          kycStatus: decided.body.status,
          sepStatus: "pending_customer_info_update",
          upgrade: false,
        });
      }
      holder = decided.customer;
    }
    const topUpReview = reviewTopUp(holder, amount, new Date());
    if (!topUpReview.ok) throw kycFailure(topUpReview);
    const rememberTopUp = () => {
      if (holder) kyc.noteTopUp(holder.id, amount);
    };
    if (deps.canReceive && (tx.status === "incomplete" || tx.status === "pending_user_transfer_start")) {
      // Never charge before we know the KGHS can land: a refund on mobile money is slow and manual.
      const receivable = tx.destination_account ? await deps.canReceive(tx.destination_account) : { ok: false as const, reason: "This top-up has no destination account." };
      if (!receivable.ok) throw Object.assign(new Error(`${receivable.reason} Nothing was charged.`), { status: 409 });
    }
    if (deps.floatReady && (tx.status === "incomplete" || tx.status === "pending_user_transfer_start")) {
      const float = await deps.floatReady(amount);
      if (!float.ok) throw Object.assign(new Error(`${float.reason} Nothing was charged.`), { status: 409 });
    }
    if (tx.status === "incomplete") {
      await deps.platform.rpc("request_offchain_funds", {
        transaction_id: txId,
        message: "Waiting for mobile money / card payment",
        amount_in: { asset: "iso4217:GHS", amount },
        amount_out: { asset: deps.assetId, amount },
        fee_details: { total: "0", asset: "iso4217:GHS" },
        amount_expected: { amount },
      });
    } else if (tx.status === "pending_user_transfer_start") {
      if (tx.amount_in && Number(tx.amount_in.amount) !== Number(amount)) throw Object.assign(new Error(`Pay exactly GHS ${tx.amount_in.amount} for this top-up`), { status: 400 });
    } else {
      throw Object.assign(new Error(`This top-up is ${tx.status}`), { status: 409 });
    }
    const reference = newReference(txId);
    deps.store.insert({ reference, transaction_id: txId, amount, method: body.method });
    const metadata = { sep24_transaction_id: txId, card: tx.memo };
    if (body.method === "test_card") {
      // Test-mode-only direct charge, so the hosted-checkout flow can be exercised without a browser.
      if (!deps.testMode || process.env.TEST_DIRECT_CARD !== "1" || !body.test_card) {
        deps.store.transition(reference, ["awaiting_payment"], "failed", { detail: "test_card disabled" });
        throw Object.assign(new Error("Direct test-card charges are disabled"), { status: 403 });
      }
      const charge = await deps.paystack.chargeCard({ email: body.email, amount: toPesewas(amount), reference, card: body.test_card, metadata });
      deps.log("paystack_charge", { reference, channel: "card", status: charge.data?.status, message: charge.message });
      if (!charge.data) throw new Error(charge.message);
      rememberTopUp();
      return { reference, next: "poll", status: charge.data.status, display_text: charge.data.gateway_response ?? charge.message };
    }
    if (body.method === "card") {
      const init = await deps.paystack.initialize({
        email: body.email,
        amount: toPesewas(amount),
        reference,
        channels: ["card"],
        callbackUrl: `${deps.publicUrl}/sep24/resume?session=${encodeURIComponent(body.session)}`,
        metadata,
      });
      if (!init.status) throw new Error(init.message);
      rememberTopUp();
      return { reference, next: "redirect", url: init.data.authorization_url };
    }
    if (!body.phone || !/^0\d{9}$/.test(body.phone)) throw Object.assign(new Error("Enter a 10-digit MoMo number"), { status: 400 });
    const charge = await deps.paystack.chargeMomo({ email: body.email, amount: toPesewas(amount), phone: body.phone, provider: body.provider ?? "mtn", reference, metadata });
    deps.log("paystack_charge", { reference, status: charge.data?.status, message: charge.message });
    if (!charge.data) throw new Error(charge.message);
    const st = charge.data.status;
    if (st === "failed") {
      deps.store.transition(reference, ["awaiting_payment"], "failed", { detail: charge.data.gateway_response ?? charge.message });
      throw Object.assign(new Error(charge.data.display_text || charge.data.gateway_response || "Charge failed"), { status: 402 });
    }
    rememberTopUp();
    return { reference, next: st === "send_otp" ? "otp" : "poll", status: st, display_text: charge.data.display_text ?? charge.message };
  }

  const withdrawBody = z.object({
    session: z.string(),
    phone: z.string(),
    provider: z.enum(["MTN", "VOD", "ATL"]),
  });

  async function withdraw(body: z.infer<typeof withdrawBody>) {
    if (!deps.withdrawEnabled || !deps.treasury) throw Object.assign(new Error(WITHDRAW_OFF), { status: 503 });
    if (!deps.distributionAccount) throw Object.assign(new Error("DISTRIBUTION_ACCOUNT is not configured."), { status: 500 });
    if (!/^0\d{9}$/.test(body.phone)) throw Object.assign(new Error("Enter a 10-digit MoMo number"), { status: 400 });
    const txId = txOfSession(body.session);
    const tx = await deps.platform.getTransaction(txId);
    if (!isWithdrawal(tx.kind)) throw Object.assign(new Error("This is not a withdrawal."), { status: 400 });
    const rawAmount = tx.amount_in?.amount ?? tx.amount_expected?.amount ?? "";
    const amount = Number(rawAmount).toFixed(2);
    if (!Number.isFinite(Number(amount)) || Number(amount) <= 0) throw Object.assign(new Error("This withdrawal has no amount."), { status: 400 });
    const person =
      kyc.find({ phone: body.phone, role: "driver" }) ??
      kyc.find({ phone: body.phone, role: "rider" }) ??
      kyc.find({ memo: tx.memo, role: "rider" });
    const cashReview = reviewCashOut(person, amount, new Date());
    if (!cashReview.ok) throw kycFailure(cashReview);
    const memo = withdrawMemo(txId);
    const destination = deps.distributionAccount;
    const existing = deps.store.withdraw(txId);
    if (!existing) {
      // Anchor Platform 5.0.1: request_onchain_funds moves incomplete -> pending_user_transfer_start.
      // fee_details.total is documented as a number; this server sends the same "0" string the deposit path already uses.
      await deps.platform.rpc("request_onchain_funds", {
        transaction_id: txId,
        message: "Send KGHS from your wallet",
        amount_in: { amount, asset: deps.assetId },
        amount_out: { amount, asset: "iso4217:GHS" },
        fee_details: { total: "0", asset: deps.assetId },
        amount_expected: { amount },
        destination_account: destination,
        memo,
        memo_type: "id",
      });
    }
    deps.store.saveWithdraw({ transaction_id: txId, phone: body.phone, provider: body.provider, amount, memo, destination });
    if (person) kyc.noteCashOut(person.id, amount);
    const message = `Send ${amount} KGHS from your wallet to ${destination}. Memo ${memo} (type id). The test transfer starts after that payment lands. No real cedis move.`;
    return { destination_account: destination, memo, memo_type: "id" as const, amount, asset: deps.assetId, message };
  }

  function customerAllowed(req: IncomingMessage): boolean {
    const auth = req.headers.authorization?.replace(/^Bearer\s+/, "") ?? "";
    try {
      return hasAudience(verifyJwt(deps.callbackSecret, auth), "callback_api");
    } catch {
      return false;
    }
  }

  async function customerApi(req: IncomingMessage, url: URL, res: ServerResponse): Promise<boolean> {
    const p = url.pathname;
    const root = p === "/callbacks/customer" || p === "/kyc/customer";
    const nested = p.startsWith("/callbacks/customer/") || p.startsWith("/kyc/customer/");
    if (!root && !nested) return false;
    if (!customerAllowed(req)) {
      json(res, 401, { error: "unauthorized" });
      return true;
    }
    const id = nested ? decodeURIComponent(p.split("/").pop() ?? "") : "";
    if (req.method === "DELETE" && id) {
      kyc.remove(id);
      json(res, 200, { id });
      return true;
    }
    if (req.method === "GET" && root) {
      const type = url.searchParams.get("type") ?? undefined;
      const role: KycRole | undefined = type === "driver" ? "driver" : type ? "rider" : undefined;
      const customer = kyc.find({
        id: url.searchParams.get("id") ?? undefined,
        account: url.searchParams.get("account") ?? undefined,
        memo: url.searchParams.get("memo") ?? undefined,
        phone: url.searchParams.get("mobile_number") ?? undefined,
        role,
      });
      json(res, 200, sep12Get(customer, type));
      return true;
    }
    if (req.method === "PUT" && root) {
      const parsed = parseCustomerBody(req.headers["content-type"]?.toString() ?? "application/json", await raw(req));
      if (!parsed.ok) {
        json(res, 400, { message: parsed.message, status: "NEEDS_INFO", code: "verification_needed" });
        return true;
      }
      const decided = kyc.put(parsed.value);
      json(res, decided.httpStatus, { ...decided.body, id: decided.customer?.id ?? decided.body.id, code: decided.httpStatus === 200 ? undefined : "verification_needed" });
      return true;
    }
    json(res, 404, { message: "Not found" });
    return true;
  }

  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", deps.publicUrl);
      const p = url.pathname;
      if (await customerApi(req, url, res)) return;
      if (req.method === "GET" && p === "/health") return json(res, 200, { ok: true });
      if (req.method === "GET" && p === "/sep24/assets/archivo.woff2") {
        res.writeHead(200, { "content-type": "font/woff2", "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff" });
        return void res.end(archivoFont());
      }
      if (req.method === "GET" && p === "/sep24/assets/icon.svg") {
        res.writeHead(200, { "content-type": "image/svg+xml", "cache-control": "public, max-age=86400", "x-content-type-options": "nosniff" });
        return void res.end(ICON_SVG);
      }
      if (req.method === "GET" && p === "/sep24/interactive") return await interactive(url, res);
      if (req.method === "GET" && p === "/sep24/resume") {
        const session = url.searchParams.get("session") ?? "";
        const txId = txOfSession(session);
        // Read-only: show the card and amount again when Paystack's hosted checkout sends the rider back.
        const tx = await deps.platform.getTransaction(txId).catch(() => undefined);
        return html(
          res,
          200,
          depositPage({
            session,
            amount: tx?.amount_in?.amount ?? tx?.amount_expected?.amount ?? "",
            card: tx?.memo ?? "",
            resume: true,
            needsKyc: needsRiderCheck(tx?.memo),
            ...pageBase,
          }),
        );
      }
      if (req.method === "POST" && p === "/sep24/pay") return json(res, 200, await pay(payBody.parse(JSON.parse((await raw(req)).toString("utf8")))));
      if (req.method === "POST" && p === "/sep24/withdraw") return json(res, 200, await withdraw(withdrawBody.parse(JSON.parse((await raw(req)).toString("utf8")))));
      if (req.method === "POST" && p === "/sep24/otp") {
        const b = otpBody.parse(JSON.parse((await raw(req)).toString("utf8")));
        const txId = txOfSession(b.session);
        const row = deps.store.get(b.reference);
        if (!row || row.transaction_id !== txId) return json(res, 404, { message: "Unknown payment" });
        const r = await deps.paystack.submitOtp(b.reference, b.otp);
        return json(res, 200, { status: r.data?.status, display_text: r.data?.display_text ?? r.message });
      }
      if (req.method === "GET" && p === "/sep24/status") {
        const txId = txOfSession(url.searchParams.get("session") ?? "");
        const reference = url.searchParams.get("reference") ?? "";
        const row = deps.store.get(reference);
        if (!row || row.transaction_id !== txId) return json(res, 404, { message: "Unknown payment" });
        const after = (await settle(deps, reference)) ?? row;
        return json(res, 200, { state: after.state, stellar_tx: after.stellar_tx, detail: after.state === "failed" ? after.detail : null, hint: deps.testMode && row.method === "momo" ? "(test mode approves automatically)" : "" });
      }
      if (req.method === "GET" && p === "/sep24/more_info") {
        return html(res, 200, simplePage("KwanPass top-up", "Check the KwanPass app for the status of your top-up."));
      }
      if (req.method === "POST" && p === "/paystack/webhook") {
        const body = await raw(req);
        if (!verifyPaystackSignature(deps.paystackSecret, body, req.headers["x-paystack-signature"]?.toString())) return json(res, 401, { message: "bad signature" });
        const evt = JSON.parse(body.toString("utf8")) as { event?: string; data?: { reference?: string } };
        if (evt.event === "charge.success" && evt.data?.reference) {
          // Never trust the webhook body for amounts: settle() re-verifies with Paystack.
          await settle(deps, evt.data.reference);
        }
        return json(res, 200, { ok: true });
      }
      // Anchor Platform -> business server callbacks (JWT-authenticated).
      if (p.startsWith("/callbacks/")) {
        const auth = req.headers.authorization?.replace(/^Bearer\s+/, "") ?? "";
        try {
          if (!hasAudience(verifyJwt(deps.callbackSecret, auth), "callback_api")) throw new Error("aud");
        } catch {
          return json(res, 401, { error: "unauthorized" });
        }
        const body = await raw(req);
        if (req.method === "POST" && p === "/callbacks/event") {
          const evt = JSON.parse(body.toString("utf8") || "{}") as { type?: string; transaction?: { id?: string; status?: string } };
          deps.log("ap_event", { type: evt.type, id: evt.transaction?.id, status: evt.transaction?.status });
          return json(res, 200, {});
        }
        return json(res, 404, { error: "not implemented" });
      }
      return json(res, 404, { message: "Not found" });
    } catch (e) {
      const status = (e as { status?: number }).status ?? (e instanceof z.ZodError ? 400 : 500);
      const message = e instanceof z.ZodError ? e.issues[0]?.message : e instanceof Error ? e.message : String(e);
      const extra = e as { code?: string; kycStatus?: string; sepStatus?: string; upgrade?: boolean };
      deps.log("anchor_error", { status, code: extra.code, message: String(message).replace(/sk_(test|live)_[A-Za-z0-9]+/g, "sk_***").slice(0, 300) });
      return json(res, status, {
        message: status === 500 ? "Something went wrong" : message,
        ...(extra.code ? { code: extra.code, status: extra.sepStatus, kyc_status: extra.kycStatus, upgrade: extra.upgrade || undefined } : {}),
      });
    }
  });
}
