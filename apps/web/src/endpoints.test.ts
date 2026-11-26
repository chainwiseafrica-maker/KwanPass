import { describe, expect, it } from "vitest";
import { joinBase } from "./endpoints";

describe("service URLs", () => {
  it("keeps a relative path when the host is unset", () => {
    expect(joinBase(undefined, "/api/health")).toBe("/api/health");
    expect(joinBase("  ", "/api/payments/kp_ab")).toBe("/api/payments/kp_ab");
  });

  it("prefixes an absolute host and drops a trailing slash", () => {
    expect(joinBase("https://kwanpass-api.onrender.com/", "/api/health")).toBe(
      "https://kwanpass-api.onrender.com/api/health",
    );
  });

  it("adds https to a bare Render hostname", () => {
    expect(joinBase("kwanpass-api.onrender.com", "/api/health")).toBe(
      "https://kwanpass-api.onrender.com/api/health",
    );
  });
});
