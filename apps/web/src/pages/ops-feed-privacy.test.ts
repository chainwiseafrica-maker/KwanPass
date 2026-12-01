import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/** R5-3: public /ops feed must not show full card ids or tx hashes. */
describe("ops feed privacy", () => {
  it("masks card numbers and omits TxLink from the public feed", () => {
    const src = readFileSync(resolve(process.cwd(), "src/pages/Ops.tsx"), "utf8");
    expect(src).toContain("card …{event.card.toString().slice(-4)}");
    expect(src).toContain('["Card", `…${selected.card.toString().slice(-4)}`]');
    expect(src).not.toMatch(/ops-feed[\s\S]*<TxLink/);
  });
});
