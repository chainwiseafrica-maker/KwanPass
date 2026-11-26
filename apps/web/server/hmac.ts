import { createHmac } from "node:crypto";

/** Same HMAC as services/api: hex SHA-256 over `timestamp.body`. */
export function signBody(secret: string, timestamp: string, rawBody: string): string {
  return createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex");
}
