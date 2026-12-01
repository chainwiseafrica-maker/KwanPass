import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/** KP-001: returning passkey sign-in looks up Mercury; CSP must allow it. */
describe("Render CSP connect-src", () => {
  it("allows the Mercury testnet indexer used by passkey reopen", () => {
    const root = resolve(process.cwd(), "../..");
    const qns7 = readFileSync(resolve(root, "render.anchor.yaml"), "utf8");
    const generic = readFileSync(resolve(root, "render.yaml"), "utf8");
    expect(qns7).toContain("https://testnet.mercurydata.app");
    expect(generic).toContain("https://testnet.mercurydata.app");
    expect(qns7).toMatch(/connect-src[^"]*testnet\.mercurydata\.app/);
  });
});
