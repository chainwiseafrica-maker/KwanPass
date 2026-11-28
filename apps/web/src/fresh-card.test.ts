import { describe, expect, it } from "vitest";
import { CAP_RESET_NOTE, isCapMessage, presentCapError } from "./fresh-card";

describe("presentCapError", () => {
  it("explains when the daily cap returns", () => {
    expect(presentCapError("Daily cap reached")).toContain(CAP_RESET_NOTE);
  });
  it("tells the cap apart from real errors", () => {
    expect(isCapMessage(presentCapError("Daily cap reached"))).toBe(true);
    expect(isCapMessage("Low balance")).toBe(false);
    expect(isCapMessage(undefined)).toBe(false);
  });
  it("passes other errors through", () => {
    expect(presentCapError("Card is blocked")).toBe("Card is blocked");
  });
});
