import { beforeEach, describe, expect, it, vi } from "vitest";
import { GHANA_CARD_OK, GHANA_CARD_REJECT } from "@kwanpass/clients";
import { riderRecord, submitKyc } from "./kyc-client";

const store = new Map<string, string>();

beforeEach(() => {
  store.clear();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  };
  vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 200, headers: { "content-type": "application/json" } })));
});

describe("KYC submit", () => {
  it("keeps an empty 200 on the phone, so the demo ids pass and fail", async () => {
    const passed = await submitKyc({ type: "rider", memo: "1", mobile_number: "0240000000", id_number: GHANA_CARD_OK });
    expect(passed.localOnly).toBe(true);
    expect(passed.customer?.status).toBe("ACCEPTED");
    expect(passed.message).not.toBe("Check failed.");

    const refused = await submitKyc({ type: "rider", memo: "2", mobile_number: "0240000000", id_number: GHANA_CARD_REJECT });
    expect(refused.localOnly).toBe(true);
    expect(refused.customer?.status).toBe("REJECTED");
    expect(refused.message).not.toBe("Check failed.");
  });

  it("treats a non-JSON 200 the same way", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<!doctype html>", { status: 200, headers: { "content-type": "text/html" } })));
    const passed = await submitKyc({ type: "driver", account: "C1", id_number: GHANA_CARD_OK, photo_id_front: "device", photo_id_back: "device" });
    expect(passed.localOnly).toBe(true);
    expect(passed.customer?.status).toBe("ACCEPTED");
  });

  it("treats every card on a verified wallet as checked (B4-1)", async () => {
    await submitKyc({
      type: "rider",
      memo: "7668559",
      account: "CWALLET",
      mobile_number: "0240000000",
      id_number: GHANA_CARD_OK,
    });
    expect(riderRecord("7668559", { account: "CWALLET" })?.status).toBe("ACCEPTED");
    expect(riderRecord("7508957", { account: "CWALLET" })?.status).toBe("ACCEPTED");
    expect(riderRecord("7508957")?.status).not.toBe("ACCEPTED");
  });
});
