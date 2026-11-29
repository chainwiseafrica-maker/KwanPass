import { createHmac, timingSafeEqual } from "node:crypto";

/** Paystack REST client (test mode keys work against the same API). */
export interface PaystackCharge {
  status: string; // success | pay_offline | send_otp | failed | pending | ...
  reference: string;
  display_text?: string;
  amount?: number;
  currency?: string;
  gateway_response?: string;
}

export class Paystack {
  constructor(private secretKey: string, private fetchImpl: typeof fetch = fetch, private base = "https://api.paystack.co") {}

  private async call<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<{ status: boolean; message: string; data: T }> {
    const res = await this.fetchImpl(`${this.base}${path}`, {
      method: init.method ?? "GET",
      headers: { authorization: `Bearer ${this.secretKey}`, "content-type": "application/json" },
      body: init.body ? JSON.stringify(init.body) : undefined,
    });
    const json = (await res.json()) as { status: boolean; message: string; data: T };
    if (!res.ok && !json.data) throw new Error(`paystack ${path}: ${json.message ?? res.status}`);
    return json;
  }

  /** Mobile money charge (Ghana: mtn | vod | atl). Amount in pesewas. */
  async chargeMomo(input: { email: string; amount: number; phone: string; provider: string; reference: string; metadata?: Record<string, unknown> }) {
    return this.call<PaystackCharge>("/charge", {
      method: "POST",
      body: {
        email: input.email,
        amount: input.amount,
        currency: "GHS",
        reference: input.reference,
        mobile_money: { phone: input.phone, provider: input.provider },
        metadata: input.metadata,
      },
    });
  }

  /**
   * Direct card charge. Test mode only: it needs the PAN on our server, which a
   * live anchor must never do (live cards go through the hosted checkout).
   */
  async chargeCard(input: { email: string; amount: number; reference: string; card: { number: string; cvv: string; expiry_month: string; expiry_year: string }; metadata?: Record<string, unknown> }) {
    if (!this.secretKey.startsWith("sk_test_")) throw new Error("direct card charges are test-mode only");
    return this.call<PaystackCharge>("/charge", {
      method: "POST",
      body: { email: input.email, amount: input.amount, currency: "GHS", reference: input.reference, card: input.card, metadata: input.metadata },
    });
  }

  async submitOtp(reference: string, otp: string) {
    return this.call<PaystackCharge>("/charge/submit_otp", { method: "POST", body: { reference, otp } });
  }

  /** Hosted checkout for cards (Paystack collects the card, 3DS etc.). */
  async initialize(input: { email: string; amount: number; reference: string; callbackUrl: string; channels: string[]; metadata?: Record<string, unknown> }) {
    return this.call<{ authorization_url: string; access_code: string; reference: string }>("/transaction/initialize", {
      method: "POST",
      body: {
        email: input.email,
        amount: input.amount,
        currency: "GHS",
        reference: input.reference,
        callback_url: input.callbackUrl,
        channels: input.channels,
        metadata: input.metadata,
      },
    });
  }

  /** Ghana MoMo recipient. Test mode accepts 0551234987 / MTN and does not pay a real wallet. */
  async createMomoRecipient(input: { name: string; phone: string; provider: "MTN" | "VOD" | "ATL" }) {
    if (!this.secretKey.startsWith("sk_test_")) throw new Error("MoMo cash-out in this build is Paystack test mode only.");
    return this.call<{ recipient_code: string }>("/transferrecipient", {
      method: "POST",
      body: { type: "mobile_money", name: input.name, account_number: input.phone, bank_code: input.provider, currency: "GHS" },
    });
  }

  /** Amount is pesewas. Test transfers return success and do not move real cedis. */
  async transfer(input: { amount: number; recipient: string; reference: string; reason: string }) {
    if (!this.secretKey.startsWith("sk_test_")) throw new Error("MoMo cash-out in this build is Paystack test mode only.");
    return this.call<{ transfer_code: string; reference: string; status: string }>("/transfer", {
      method: "POST",
      body: { source: "balance", amount: input.amount, recipient: input.recipient, reference: input.reference, reason: input.reason, currency: "GHS" },
    });
  }

  async verify(reference: string) {
    return this.call<{ status: string; reference: string; amount: number; currency: string; channel: string; gateway_response: string; id: number }>(
      `/transaction/verify/${encodeURIComponent(reference)}`,
    );
  }
}

/** Paystack signs webhooks with HMAC-SHA512 of the raw body using the secret key. */
export function verifyPaystackSignature(secretKey: string, rawBody: Buffer, signature: string | undefined): boolean {
  if (!signature || !/^[0-9a-f]{128}$/.test(signature)) return false;
  const want = createHmac("sha512", secretKey).update(rawBody).digest();
  const got = Buffer.from(signature, "hex");
  return want.length === got.length && timingSafeEqual(want, got);
}
