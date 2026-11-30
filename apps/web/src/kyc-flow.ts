import { reviewCashOut, reviewDriverOnline, reviewTopUp, type Customer } from "@kwanpass/clients";

/** Stable paths for the rider/driver onboarding split to open. */
export const RIDER_VERIFY_PATH = "/verify/rider";
export const RIDER_LIMIT_PATH = "/verify/rider/limit";
export const DRIVER_VERIFY_PATH = "/verify/driver";

export type KycHook = { allow: true } | { allow: false; to: string; message: string; code: string };

/**
 * Call before the first top-up, and before any later top-up.
 * No check is required until money is added. A normal amount passes after the light check.
 * An amount over the demo cap points at the optional higher limit.
 */
export function riderTopUpHook(customer: Customer | null, amountGhs: string, now = new Date()): KycHook {
  const review = reviewTopUp(customer, amountGhs, now);
  if (review.ok) return { allow: true };
  return { allow: false, to: review.upgrade ? RIDER_LIMIT_PATH : RIDER_VERIFY_PATH, message: review.message, code: review.code };
}

/** Call before cashing a card balance out to a wallet or to mobile money. */
export function riderCashOutHook(customer: Customer | null, amountGhs: string, now = new Date()): KycHook {
  const review = reviewCashOut(customer, amountGhs, now);
  if (review.ok) return { allow: true };
  return { allow: false, to: review.upgrade ? RIDER_LIMIT_PATH : RIDER_VERIFY_PATH, message: review.message, code: review.code };
}

/** Call before the meter starts and before a driver payout. */
export function driverOnlineHook(customer: Customer | null): KycHook {
  const review = reviewDriverOnline(customer);
  if (review.ok) return { allow: true };
  return { allow: false, to: DRIVER_VERIFY_PATH, message: review.message, code: review.code };
}
