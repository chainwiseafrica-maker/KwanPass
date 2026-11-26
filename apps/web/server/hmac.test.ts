import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { signBody } from "./hmac.js";

describe("request signature", () => {
  it("matches HMAC-SHA256 of timestamp.body", () => {
    const secret = "test-webhook-secret";
    const timestamp = "1700000000";
    const raw = JSON.stringify({ card: "1001", amount: "50", method: "momo" });
    const expected = createHmac("sha256", secret).update(`${timestamp}.${raw}`).digest("hex");
    expect(signBody(secret, timestamp, raw)).toBe(expected);
  });
});
