import { describe, expect, it } from "vitest";
import {
  GHANA_CARD_OK,
  GHANA_CARD_REJECT,
  KYC_DEMO_LIMITS,
  decidePut,
  driverSubmitFields,
  limitSentence,
  normalizeGhanaMobile,
  reviewCashOut,
  reviewDriverOnline,
  reviewDriverPayout,
  reviewTopUp,
  sanitizeCustomerInput,
  sep12Get,
  type Customer,
} from "./kyc.js";

const NOW = new Date("2026-12-04T12:00:00.000Z");

function rider(over: Partial<Customer> = {}): Customer {
  const decided = decidePut(null, { type: "rider", memo: "7372102", mobile_number: "0240000000", id_number: GHANA_CARD_OK }, NOW, "cust-rider");
  if (!decided.customer) throw new Error("expected a rider");
  return { ...decided.customer, ...over };
}

describe("demo limits", () => {
  it("labels the numbers as demo placeholders, not Bank of Ghana figures", () => {
    expect(KYC_DEMO_LIMITS.notice).toMatch(/not Bank of Ghana/i);
    expect(KYC_DEMO_LIMITS.rider.topUpGhs).toBe("50.00");
    expect(KYC_DEMO_LIMITS.riderPlus.topUpGhs).toBe("1000.00");
  });
});

describe("Ghana mobile numbers", () => {
  it("normalizes local and +233 forms and rejects non-Ghana numbers", () => {
    expect(normalizeGhanaMobile("0240000000")).toBe("0240000000");
    expect(normalizeGhanaMobile("024 000 0000")).toBe("0240000000");
    expect(normalizeGhanaMobile("+233240000000")).toBe("0240000000");
    expect(normalizeGhanaMobile("+233 55 700 0000")).toBe("0557000000");
    expect(normalizeGhanaMobile("233557000000")).toBe("0557000000");
    expect(normalizeGhanaMobile("+15551234567")).toBeNull();
    expect(normalizeGhanaMobile("12345")).toBeNull();
    expect(normalizeGhanaMobile("")).toBeNull();
  });

  it("accepts +233 on the rider check and stores the local form", () => {
    const ok = decidePut(null, { type: "rider", memo: "42", mobile_number: "+233557000000", id_number: GHANA_CARD_OK }, NOW, "c-intl");
    expect(ok.httpStatus).toBe(200);
    expect(ok.customer?.status).toBe("ACCEPTED");
    expect(ok.customer?.phone).toBe("0557000000");
    const bad = decidePut(null, { type: "rider", memo: "42", mobile_number: "+15551234567", id_number: GHANA_CARD_OK }, NOW, "c-us");
    expect(bad.httpStatus).toBe(400);
    expect(bad.body.message).toMatch(/Ghana mobile/i);
  });
});

describe("Ghana Card test mode", () => {
  it("accepts a formatted number and refuses the known test number", () => {
    const ok = decidePut(null, { type: "sep24-deposit", memo: "42", mobile_number: "0240000000", id_number: GHANA_CARD_OK }, NOW, "c1");
    expect(ok.customer?.status).toBe("ACCEPTED");
    expect(ok.customer?.tier).toBe("rider");
    expect(ok.body.status).toBe("ACCEPTED");
    const refused = decidePut(null, { type: "rider", memo: "42", mobile_number: "0240000000", id_number: GHANA_CARD_REJECT }, NOW, "c2");
    expect(refused.customer?.status).toBe("REJECTED");
    expect(refused.body.status).toBe("REJECTED");
    expect(refused.body.message).toMatch(/refused/i);
  });

  it("asks for the mobile number and Ghana Card before the first top-up, and does not ask for a photo", () => {
    const missing = decidePut(null, { type: "rider", memo: "42", mobile_number: "0240000000" }, NOW, "c3");
    expect(missing.httpStatus).toBe(400);
    expect(missing.body.status).toBe("NEEDS_INFO");
    expect(missing.body.fields?.id_number).toBeTruthy();
    expect(missing.body.fields?.photo_id_front).toBeUndefined();
    const fresh = sep12Get(null, "sep24-deposit");
    expect(fresh.status).toBe("NEEDS_INFO");
    expect(fresh.fields?.mobile_number?.type).toBe("string");
    expect(fresh.fields?.photo_id_front).toBeUndefined();
  });
});

describe("reviewTopUp", () => {
  it("blocks the first top-up until the light check, then allows a normal amount", () => {
    const first = reviewTopUp(null, "20.00", NOW);
    expect(first.ok).toBe(false);
    if (first.ok) return;
    expect(first.code).toBe("verification_needed");
    expect(first.status).toBe("pending_customer_info_update");
    expect(first.message).toMatch(/Nothing was charged/);
    const again = reviewTopUp(rider(), "50.00", NOW);
    expect(again.ok).toBe(true);
  });

  it("points an amount above the normal limit at the optional higher check", () => {
    const over = reviewTopUp(rider(), "100.00", NOW);
    expect(over.ok).toBe(false);
    if (over.ok) return;
    expect(over.upgrade).toBe(true);
    expect(over.message).toMatch(/50\.00/);
    const plus = decidePut(rider(), { type: "rider-plus", first_name: "Ama", last_name: "Mensah", birth_date: "1992-04-03" }, NOW, "cust-rider");
    expect(plus.customer?.tier).toBe("rider_plus");
    expect(reviewTopUp(plus.customer, "100.00", NOW).ok).toBe(true);
    const still = reviewTopUp(plus.customer, "1000.01", NOW);
    expect(still.ok).toBe(false);
    if (!still.ok) expect(still.upgrade).toBe(false);
  });

  it("counts the day's top-ups against the demo cap", () => {
    const loaded = rider({ toppedUpDay: "2026-12-04", toppedUpDayGhs: "120.00" });
    const over = reviewTopUp(loaded, "40.00", NOW);
    expect(over.ok).toBe(false);
    if (!over.ok) expect(over.message).toMatch(/today/i);
  });
});

describe("cash out and drivers", () => {
  it("allows a checked rider to cash out inside the demo cap and blocks anyone else", () => {
    expect(reviewCashOut(null, "10.00", NOW).ok).toBe(false);
    expect(reviewCashOut(rider(), "50.00", NOW).ok).toBe(true);
    const over = reviewCashOut(rider(), "80.00", NOW);
    expect(over.ok).toBe(false);
  });

  it("keeps the meter and the payout closed until the driver check passes", () => {
    expect(reviewDriverOnline(null).ok).toBe(false);
    expect(reviewDriverOnline(rider()).ok).toBe(false);
    const fields = driverSubmitFields({ idNumber: GHANA_CARD_OK, cardPhoto: true, licencePhoto: true });
    if ("error" in fields) throw new Error(fields.error);
    expect(fields.photo_id_front).toBe("device");
    expect(JSON.stringify(fields)).not.toMatch(/base64|data:image/);
    const driver = decidePut(null, fields, NOW, "cust-driver");
    expect(driver.customer?.status).toBe("ACCEPTED");
    expect(driver.customer?.tier).toBe("driver");
    expect(reviewDriverOnline(driver.customer).ok).toBe(true);
    expect(reviewDriverPayout(driver.customer, "10.00", NOW).ok).toBe(true);
    const refusedFields = driverSubmitFields({ idNumber: GHANA_CARD_REJECT, cardPhoto: true, licencePhoto: true });
    if ("error" in refusedFields) throw new Error(refusedFields.error);
    const refused = decidePut(null, refusedFields, NOW, "cust-bad");
    expect(refused.customer?.status).toBe("REJECTED");
    expect(reviewDriverOnline(refused.customer).ok).toBe(false);
    expect(reviewDriverPayout(refused.customer, "10.00", NOW).ok).toBe(false);
  });

  it("refuses a photo payload and a missing licence photo", () => {
    const leaked = sanitizeCustomerInput({
      type: "driver",
      id_number: GHANA_CARD_OK,
      photo_id_front: `data:image/jpeg;base64,${"A".repeat(80)}`,
      photo_id_back: "device",
    });
    expect(leaked.ok).toBe(false);
    if (!leaked.ok) expect(leaked.message).toMatch(/phone/i);
    const bare = driverSubmitFields({ idNumber: GHANA_CARD_OK, cardPhoto: true, licencePhoto: false });
    expect("error" in bare).toBe(true);
  });
});

describe("limit copy", () => {
  it("says the normal limit in plain words", () => {
    expect(limitSentence(null)).toMatch(/first time you add money/i);
    expect(limitSentence(rider())).toMatch(/GHS 50\.00/);
    expect(limitSentence(rider({ tier: "rider_plus" }))).toMatch(/GHS 1,000\.00|GHS 1000\.00/);
  });
});
