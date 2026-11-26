import { createHmac, timingSafeEqual } from "node:crypto";
import { ApiError } from "./errors.js";

export const MAX_SKEW_SECONDS = 300;

export function signBody(secret: string, timestamp: string, rawBody: string): string {
  return createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex");
}

export function verifySignature(
  secret: string,
  timestamp: string | undefined,
  signature: string | undefined,
  rawBody: string,
  nowSeconds: number,
  maxSkew = MAX_SKEW_SECONDS,
): void {
  if (!timestamp || !/^\d+$/.test(timestamp) || !signature) {
    throw new ApiError(401, "Invalid signature.");
  }
  const stamped = Number(timestamp);
  if (!Number.isSafeInteger(stamped) || Math.abs(nowSeconds - stamped) > maxSkew) {
    throw new ApiError(401, "Stale timestamp.");
  }
  const expected = Buffer.from(signBody(secret, timestamp, rawBody), "utf8");
  const given = Buffer.from(signature.trim().toLowerCase(), "utf8");
  const compare = given.length === expected.length ? given : Buffer.alloc(expected.length);
  const matches = timingSafeEqual(expected, compare) && given.length === expected.length;
  if (!matches) {
    throw new ApiError(401, "Invalid signature.");
  }
}
