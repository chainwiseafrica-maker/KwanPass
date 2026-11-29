import { describe, expect, it } from "vitest";
import { explainRecoveryError, explainRefundError, explainWithdrawError, isRecoveryAddress, parseRecoveryAddress } from "./recovery";

const ACCOUNT = "GD2NU6QJXVPPODWKZBEWLNM4AFAD7DDKSXEOUYWCJVXLZLY4FQBVYSAX";
const CONTRACT = "CAIADCSLFLYFSWVDAXM2AYQKXUB4IVMM36KLMH3ZIKBP2ESATPBCAZMR";

describe("parseRecoveryAddress", () => {
  it("accepts a G account and a C contract, and rejects anything else", () => {
    expect(parseRecoveryAddress(`  ${ACCOUNT}  `)).toBe(ACCOUNT);
    expect(parseRecoveryAddress(CONTRACT)).toBe(CONTRACT);
    expect(isRecoveryAddress(ACCOUNT)).toBe(true);
    for (const bad of ["", "not-an-address", `${ACCOUNT}X`, "M".padEnd(69, "A"), ACCOUNT.toLowerCase(), `S${ACCOUNT.slice(1)}`]) {
      expect(isRecoveryAddress(bad)).toBe(false);
      expect(() => parseRecoveryAddress(bad)).toThrow(/Stellar account/);
    }
  });
});

describe("recovery and refund errors", () => {
  it("says when the passkey was cancelled", () => {
    expect(explainRecoveryError(new Error("The operation either timed out or was not allowed."))).toMatch(/cancelled/);
    expect(explainRefundError(new Error("user denied"))).toMatch(/Nothing was sent/);
  });
  it("refuses a frozen card and a stranger without dumping XDR", () => {
    expect(explainRecoveryError("HostError: Error(Contract, #3)")).toMatch(/frozen/);
    expect(explainRecoveryError("Error(Contract, #12)")).toMatch(/Only the owner/);
    expect(explainWithdrawError("Error(Contract, #3)")).toMatch(/recovery address/);
  });
  it("tells ops the refund destination is already stored", () => {
    expect(explainRefundError("Error(Contract, #9)")).toMatch(/no recovery address/);
    expect(explainRefundError("Error(Contract, #2)")).toMatch(/no balance left/);
    expect(explainRefundError("Error(Contract, #1)")).toMatch(/ops role/);
    expect(explainRefundError("Error(Contract, #9)")).not.toMatch(/validator/);
  });
});
