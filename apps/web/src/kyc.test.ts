import { beforeEach, describe, expect, it } from "vitest";
import { GHANA_CARD_OK, GHANA_CARD_REJECT, decidePut } from "@kwanpass/clients";
import { rememberKyc } from "./kyc-client";
import { canGoOnline, requireKyc, riderMayAddMoney } from "./kyc";

const store = new Map<string, string>();

beforeEach(() => {
  store.clear();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  };
});

function accept(input: Parameters<typeof decidePut>[1], id: string) {
  const decided = decidePut(null, input, new Date("2026-11-30T12:00:00Z"), id);
  if (decided.customer) rememberKyc(decided.customer);
  return decided.customer;
}

describe("onboarding gates use the merged checks", () => {
  it("keeps the first top-up closed until GHA-000000001-0 is accepted, and refuses GHA-000000000-0", () => {
    expect(riderMayAddMoney("1001", "20.00")).toBe(false);
    expect(requireKyc("rider-first-topup", { card: "1001", amountGhs: "20.00" })).toMatchObject({
      status: "missing",
      to: "/verify/rider",
    });
    accept({ type: "rider", memo: "1001", mobile_number: "0241234567", id_number: GHANA_CARD_OK }, "rider-ok");
    expect(requireKyc("rider-first-topup", { card: "1001", amountGhs: "20.00" }).status).toBe("verified");
    expect(riderMayAddMoney("1001", "20.00")).toBe(true);
    accept({ type: "rider", memo: "1002", mobile_number: "0241234567", id_number: GHANA_CARD_REJECT }, "rider-no");
    const refused = requireKyc("rider-first-topup", { card: "1002", amountGhs: "20.00" });
    expect(refused.status).toBe("refused");
    expect(refused.message.toLowerCase()).toMatch(/refused/);
    expect(riderMayAddMoney("1002", "20.00")).toBe(false);
  });

  it("lets a driver go online only after GHA-000000001-0, and keeps the meter off for GHA-000000000-0", () => {
    expect(canGoOnline("CDRIVER")).toBe(false);
    expect(requireKyc("driver-go-online", { account: "CDRIVER" }).to).toBe("/verify/driver");
    accept({
      type: "driver",
      account: "CDRIVER",
      id_number: GHANA_CARD_OK,
      photo_id_front: "device",
      photo_id_back: "device",
    }, "driver-ok");
    expect(requireKyc("driver-go-online", { account: "CDRIVER" }).status).toBe("verified");
    expect(canGoOnline("CDRIVER")).toBe(true);
    accept({
      type: "driver",
      account: "CREFUSED",
      id_number: GHANA_CARD_REJECT,
      photo_id_front: "device",
      photo_id_back: "device",
    }, "driver-no");
    const refused = requireKyc("driver-go-online", { account: "CREFUSED" });
    expect(refused.status).toBe("refused");
    expect(canGoOnline("CREFUSED")).toBe(false);
    expect(refused.message.toLowerCase()).toMatch(/refused/);
  });
});
