import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { GHANA_CARD_OK, decidePut } from "@kwanpass/clients";
import { driverOnlineHook, riderTopUpHook } from "./kyc-flow";
import { VerifyDriverPage, VerifyLimitPage, VerifyRiderPage } from "./pages/Verify";

function html(node: ReactNode, path: string) {
  return renderToStaticMarkup(<MemoryRouter initialEntries={[path]}>{node}</MemoryRouter>);
}

function primaryCount(markup: string): number {
  return markup.split('class="button xl wide"').length - 1;
}

describe("KYC screens", () => {
  it("asks a rider for a phone and Ghana Card, with one main button", () => {
    const markup = html(<VerifyRiderPage />, "/verify/rider");
    expect(markup).toContain("Check your number");
    expect(markup).toContain("first time you add money");
    expect(markup).toContain(`value="0240000000"`);
    expect(markup).toContain(`value="${GHANA_CARD_OK}"`);
    expect(markup).toContain("+233 is fine");
    expect(markup).toContain("Check and continue");
    expect(markup).not.toContain("photo_id");
    expect(primaryCount(markup)).toBe(1);
    expect(markup).not.toContain("validator");
  });

  it("prefills the driver Ghana Card with the passing demo value", () => {
    const markup = html(<VerifyDriverPage />, "/verify/driver?account=CDRIVER");
    expect(markup).toContain(`value="${GHANA_CARD_OK}"`);
  });

  it("keeps the higher limit optional", () => {
    const markup = html(<VerifyLimitPage />, "/verify/rider/limit");
    expect(markup).toContain("Raise your limit");
    expect(markup).toContain('href="/verify/rider?');
    expect(markup).toContain("Check now");
    expect(markup).toContain("You can skip this");
    expect(markup).toContain("Keep the normal limit");
    expect(primaryCount(markup)).toBe(1);
  });

  it("asks a driver for both photos and says they stay on the phone", () => {
    const signedOut = html(<VerifyDriverPage />, "/verify/driver");
    expect(signedOut).toContain("Sign in on the meter page first");
    expect(primaryCount(signedOut)).toBe(1);
    const markup = html(<VerifyDriverPage />, "/verify/driver?account=CDRIVER");
    expect(markup).toContain("Check before you drive");
    expect(markup).toContain("Photos stay on this phone");
    expect(markup).toContain("Submit check");
    expect(markup).toContain('data-testid="kyc-card-photo"');
    expect(markup).toContain('data-testid="kyc-licence-photo"');
    expect(primaryCount(markup)).toBe(1);
  });
});

describe("KYC hooks for onboarding", () => {
  const now = new Date("2026-12-04T12:00:00.000Z");

  it("sends the first top-up to the light check and a large amount to the optional limit", () => {
    const first = riderTopUpHook(null, "20.00", now);
    expect(first).toMatchObject({ allow: false, to: "/verify/rider" });
    const checked = decidePut(null, { type: "rider", memo: "42", mobile_number: "0240000000", id_number: GHANA_CARD_OK }, now, "c1").customer;
    expect(riderTopUpHook(checked, "20.00", now)).toEqual({ allow: true });
    expect(riderTopUpHook(checked, "100.00", now)).toMatchObject({ allow: false, to: "/verify/rider/limit" });
  });

  it("keeps the meter closed until the driver check passes", () => {
    expect(driverOnlineHook(null)).toMatchObject({ allow: false, to: "/verify/driver" });
    const rider = decidePut(null, { type: "rider", memo: "42", mobile_number: "0240000000", id_number: GHANA_CARD_OK }, now, "c1").customer;
    expect(driverOnlineHook(rider).allow).toBe(false);
    const driver = decidePut(null, { type: "driver", account: "C1", id_number: GHANA_CARD_OK, photo_id_front: "device", photo_id_back: "device" }, now, "c2").customer;
    expect(driverOnlineHook(driver)).toEqual({ allow: true });
  });
});
