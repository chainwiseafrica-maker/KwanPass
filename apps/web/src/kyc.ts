/**
 * Onboarding gates over the test-mode checks in `kyc-flow.ts`.
 *
 * `rider-first-topup` is `riderTopUpHook` (mobile number and Ghana Card on
 * `/verify/rider`). `driver-go-online` is `driverOnlineHook` (Ghana Card and
 * the two photos on `/verify/driver`). `GHA-000000001-0` is accepted.
 * `GHA-000000000-0` is refused. Records live in the KYC customer store.
 * This module does not keep a second copy.
 */
import { driverRecord, riderRecord } from "./kyc-client";
import { DRIVER_VERIFY_PATH, RIDER_VERIFY_PATH, driverOnlineHook, riderTopUpHook } from "./kyc-flow";

export type KycGate = "rider-first-topup" | "driver-go-online";

export type KycStatus = "missing" | "verified" | "refused";

export interface KycContext {
  /** Rider card number. Used when looking up a memo-only check. */
  card?: string;
  /** Amount in GHS, such as `20.00`. The rider check uses it for the demo cap. */
  amountGhs?: string;
  /** Passkey wallet. Rider checks are keyed to the wallet so every card inherits (B4-1). */
  account?: string;
}

export interface KycDecision {
  gate: KycGate;
  status: KycStatus;
  message: string;
  /** Real check screen. Empty when `status` is `verified`. */
  to: string;
}

/** Read the merged check. Does not upload anything and does not write a second record. */
export function requireKyc(gate: KycGate, context: KycContext = {}): KycDecision {
  if (gate === "rider-first-topup") {
    const hook = riderTopUpHook(
      riderRecord(context.card ?? "", { account: context.account }),
      context.amountGhs ?? "20.00",
    );
    if (hook.allow) return { gate, status: "verified", message: "Checked. You can add money.", to: "" };
    return {
      gate,
      status: hook.code === "verification_rejected" ? "refused" : "missing",
      message: hook.message,
      to: hook.to || RIDER_VERIFY_PATH,
    };
  }
  const hook = driverOnlineHook(driverRecord(context.account ?? ""));
  if (hook.allow) return { gate, status: "verified", message: "Identity checked. You can go online and collect fares.", to: "" };
  return {
    gate,
    status: hook.code === "verification_rejected" ? "refused" : "missing",
    message: hook.message,
    to: hook.to || DRIVER_VERIFY_PATH,
  };
}

export function kycStatus(gate: KycGate, context: KycContext = {}): KycDecision {
  return requireKyc(gate, context);
}

/** True only when the merged driver check has accepted this passkey. */
export function canGoOnline(account?: string | null): boolean {
  return requireKyc("driver-go-online", { account: account ?? "" }).status === "verified";
}

export function driverOnlineMessage(account?: string | null): string {
  return requireKyc("driver-go-online", { account: account ?? "" }).message;
}

/** True only when the merged rider check allows this top-up. */
export function riderMayAddMoney(card?: string | null, amountGhs = "20.00", account?: string | null): boolean {
  return requireKyc("rider-first-topup", { card: card ?? "", amountGhs, account: account ?? undefined }).status === "verified";
}
