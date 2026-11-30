import { describe, expect, it } from "vitest";
import { GHANA_CARD_OK, GHANA_CARD_REJECT } from "@kwanpass/clients";
import { signJwt } from "./jwt.js";
import { createAnchorServer } from "./server.js";
import { DepositStore } from "./store.js";
import type { PlatformClient } from "./platform.js";

const SECRET = "s".repeat(32);

async function boot() {
  const rpc: string[] = [];
  const charges: string[] = [];
  const server = createAnchorServer({
    store: new DepositStore(":memory:"),
    platform: {
      rpc: async (method: string) => {
        rpc.push(method);
        return {} as never;
      },
      getTransaction: async () => ({ id: "t1", sep: "24", kind: "deposit", status: "incomplete", destination_account: "GPOOL", memo: "7372102", memo_type: "id", amount_out: { amount: "20.00", asset: "x" } }),
    } as unknown as PlatformClient,
    paystack: {
      chargeMomo: async () => {
        charges.push("momo");
        return { status: true, message: "", data: { status: "pay_offline", display_text: "Approve" } };
      },
    } as never,
    payer: { prepare: async () => { throw new Error("unused"); }, submit: async () => undefined, lookup: async () => "notfound" as const },
    assetId: "stellar:KGHS:G",
    log: () => undefined,
    publicUrl: "http://localhost",
    interactiveJwtSecret: SECRET,
    callbackSecret: SECRET,
    sessionSecret: SECRET,
    paystackSecret: "sk_test_x",
    testMode: true,
    canReceive: async () => ({ ok: true as const }),
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const auth = { authorization: `Bearer ${signJwt(SECRET, { aud: "callback_api" }, 60)}`, "content-type": "application/json" };
  return { server, base, auth, rpc, charges };
}

describe("SEP-12 customer callbacks", () => {
  it("refuses a customer read without the callback token", async () => {
    const { server, base } = await boot();
    try {
      const res = await fetch(`${base}/callbacks/customer`);
      expect(res.status).toBe(401);
    } finally {
      server.close();
    }
  });

  it("returns NEEDS_INFO, then ACCEPTED, and REJECTED for the known test number", async () => {
    const { server, base, auth } = await boot();
    try {
      const fresh = (await (await fetch(`${base}/kyc/customer?type=sep24-deposit`, { headers: auth })).json()) as { status: string; fields?: Record<string, { type: string }> };
      expect(fresh.status).toBe("NEEDS_INFO");
      expect(fresh.fields?.mobile_number.type).toBe("string");
      expect(fresh.fields?.photo_id_front).toBeUndefined();
      const accepted = (await (await fetch(`${base}/callbacks/customer`, { method: "PUT", headers: auth, body: JSON.stringify({ type: "sep24-deposit", memo: "7372102", mobile_number: "0240000000", id_number: GHANA_CARD_OK }) })).json()) as { id: string; status: string };
      expect(accepted.status).toBe("ACCEPTED");
      const again = (await (await fetch(`${base}/kyc/customer?memo=7372102&type=sep24-deposit`, { headers: auth })).json()) as { status: string; id: string };
      expect(again).toMatchObject({ status: "ACCEPTED", id: accepted.id });
      const refused = (await (await fetch(`${base}/callbacks/customer`, { method: "PUT", headers: auth, body: JSON.stringify({ type: "rider", memo: "7372102", mobile_number: "0240000000", id_number: GHANA_CARD_REJECT }) })).json()) as { status: string; message?: string };
      expect(refused.status).toBe("REJECTED");
      expect(refused.message).toMatch(/refused/i);
    } finally {
      server.close();
    }
  });

  it("drops an uploaded photo and does not keep the bytes", async () => {
    const { server, base, auth } = await boot();
    try {
      const marker = "UNIQUE_PHOTO_BYTES_MARKER";
      const body = Buffer.from(
        `--bound\r\nContent-Disposition: form-data; name="type"\r\n\r\ndriver\r\n` +
          `--bound\r\nContent-Disposition: form-data; name="account"\r\n\r\nCACCOUNT\r\n` +
          `--bound\r\nContent-Disposition: form-data; name="id_number"\r\n\r\n${GHANA_CARD_OK}\r\n` +
          `--bound\r\nContent-Disposition: form-data; name="photo_id_front"; filename="card.jpg"\r\nContent-Type: image/jpeg\r\n\r\n${marker}${"x".repeat(80)}\r\n` +
          `--bound\r\nContent-Disposition: form-data; name="photo_id_back"; filename="licence.jpg"\r\nContent-Type: image/jpeg\r\n\r\n${marker}\r\n` +
          `--bound--\r\n`,
        "latin1",
      );
      const res = await fetch(`${base}/callbacks/customer`, { method: "PUT", headers: { ...auth, "content-type": "multipart/form-data; boundary=bound" }, body });
      const text = await res.text();
      expect(res.status).toBe(200);
      expect(text).not.toContain(marker);
      expect(text).toContain("ACCEPTED");
      const stored = await (await fetch(`${base}/kyc/customer?account=CACCOUNT&type=driver`, { headers: auth })).text();
      expect(stored).not.toContain(marker);
      expect(stored).toContain("held on the phone");
    } finally {
      server.close();
    }
  });

  it("asks for verification instead of charging when the rider is not checked", async () => {
    const { server, base, rpc, charges } = await boot();
    try {
      const session = signJwt(SECRET, { sub: "t1", aud: "kwanpass-sep24-session" }, 60);
      const res = await fetch(`${base}/sep24/pay`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ session, amount: "20.00", method: "momo", phone: "0551234987", email: "a@b.co" }),
      });
      const body = (await res.json()) as { code?: string; status?: string; message?: string };
      expect(res.status).toBe(403);
      expect(body.code).toBe("verification_needed");
      expect(body.status).toBe("pending_customer_info_update");
      expect(body.message).toMatch(/Nothing was charged/);
      expect(charges).toEqual([]);
      expect(rpc).toEqual([]);
    } finally {
      server.close();
    }
  });

  it("accepts the Ghana Card check on the pay form and then charges", async () => {
    const { server, base, charges } = await boot();
    try {
      const session = signJwt(SECRET, { sub: "t1", aud: "kwanpass-sep24-session" }, 60);
      const res = await fetch(`${base}/sep24/pay`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          session,
          amount: "20.00",
          method: "momo",
          phone: "0551234987",
          email: "a@b.co",
          mobile_number: "0240000000",
          id_number: GHANA_CARD_OK,
        }),
      });
      expect(res.status).toBe(200);
      expect(charges).toEqual(["momo"]);
    } finally {
      server.close();
    }
  });

  it("charges a checked rider for a normal amount and blocks a higher one", async () => {
    const { server, base, auth, charges } = await boot();
    try {
      expect((await fetch(`${base}/callbacks/customer`, { method: "PUT", headers: auth, body: JSON.stringify({ type: "rider", memo: "7372102", mobile_number: "0240000000", id_number: GHANA_CARD_OK }) })).status).toBe(200);
      const session = signJwt(SECRET, { sub: "t1", aud: "kwanpass-sep24-session" }, 60);
      const pay = (amount: string) =>
        fetch(`${base}/sep24/pay`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ session, amount, method: "momo", phone: "0551234987", email: "a@b.co" }) });
      expect((await pay("20.00")).status).toBe(200);
      expect(charges).toEqual(["momo"]);
      const over = await pay("100.00");
      const body = (await over.json()) as { upgrade?: boolean; code?: string };
      expect(over.status).toBe(403);
      expect(body.code).toBe("verification_needed");
      expect(body.upgrade).toBe(true);
      expect(charges).toEqual(["momo"]);
    } finally {
      server.close();
    }
  });
});
