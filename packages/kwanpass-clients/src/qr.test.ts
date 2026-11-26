import { describe, expect, it } from "vitest";
import { decodeCardPayload, encodeCardPayload, parseCardId } from "./qr.js";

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
});
