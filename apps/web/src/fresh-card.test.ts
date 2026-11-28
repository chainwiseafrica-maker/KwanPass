import { describe, expect, it } from "vitest";
import { CAP_RESET_NOTE, presentCapError } from "./fresh-card";

describe("presentCapError", () => {
  it("explains when the daily cap returns", () => {
    expect(presentCapError("Daily cap reached")).toContain(CAP_RESET_NOTE);
  });
  it("passes other errors through", () => {
    expect(presentCapError("Card is blocked")).toBe("Card is blocked");
  });
});
