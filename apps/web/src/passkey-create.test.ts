import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("passkey create algorithms", () => {
  const src = readFileSync(resolve(process.cwd(), "src/passkey.ts"), "utf8");

  it("offers ES256 and RS256 pubKeyCredParams while creating a wallet", () => {
    expect(src).toContain("alg: -7");
    expect(src).toContain("alg: -257");
    expect(src).toContain("pubKeyCredParams");
    expect(src).toContain("createPasskeyWallet");
  });
});
