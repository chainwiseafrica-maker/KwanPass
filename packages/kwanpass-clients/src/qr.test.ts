import { describe, expect, it } from "vitest";
import { decodeCardPayload, encodeCardChallenge, encodeCardPayload, parseCardId, presentationOf } from "./qr.js";

describe("card QR payload", () => {
  it("round-trips a card id", () => {
    expect(encodeCardPayload(1001n)).toBe("kwanpass:1:1001");
    expect(decodeCardPayload("  kwanpass:1:1001\n")).toBe(1001n);
    expect(decodeCardPayload(encodeCardPayload("42"))).toBe(42n);
  });

  it("rejects anything that is not a canonical card payload", () => {
    expect(() => decodeCardPayload("hello")).toThrow(/KwanPass card/);
    expect(() => decodeCardPayload("kwanpass:1:")).toThrow(/KwanPass card/);
    expect(() => decodeCardPayload("kwanpass:1:01001")).toThrow(/digits/);
    expect(() => decodeCardPayload("kwanpass:1:1001 extra")).toThrow(/KwanPass card/);
    expect(() => decodeCardPayload("kwanpass:2:1001")).toThrow(/KwanPass card/);
    expect(() => parseCardId("-1")).toThrow(/digits/);
    expect(() => parseCardId("18446744073709551616")).toThrow(/fit/);
  });

  it("treats a holder challenge or a physical tag as presented, and a typed number as not", () => {
    expect(encodeCardChallenge(42n, "ab".repeat(8))).toBe("kwanpass:3:42:abababababababab");
    expect(presentationOf("kwanpass:3:42:abababababababab")).toEqual({ card: 42n, nonce: "abababababababab" });
    expect(presentationOf("kwanpass:2:42:" + "ab".repeat(16))?.card).toBe(42n);
    expect(presentationOf("1001")).toBeNull();
    expect(presentationOf("kwanpass:1:1001")).toBeNull();
  });
});
