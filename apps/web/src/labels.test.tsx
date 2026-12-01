import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { formatKghs, formatMoney, KGHS_NOTE } from "./display";
import { KghsNote, Money } from "./ui";

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (name === "node_modules" || name === "dist") return [];
    return statSync(full).isDirectory() ? files(full) : [full];
  });
}
const webSrc = new URL(".", import.meta.url).pathname;
const anchorSrc = new URL("../../../services/anchor/src/", import.meta.url).pathname;
const templates = new URL("../../../services/anchor/platform/config/", import.meta.url).pathname;

describe("label rule: GHS for fares, KGHS for the on-chain unit", () => {
  it("formats the two units from one place", () => {
    expect(formatMoney(50_000_000n)).toBe("GHS 5.00");
    expect(formatKghs(50_000_000n)).toBe("KGHS 5.00");
    expect(KGHS_NOTE).toBe("1 KGHS = GHS 1");
  });
  it("Money and KghsNote render the shared strings", () => {
    expect(renderToStaticMarkup(<Money value={80_000_000n} />)).toContain("GHS 8.00");
    expect(renderToStaticMarkup(<Money value={80_000_000n} unit="kghs" />)).toContain("KGHS 8.00");
    expect(renderToStaticMarkup(<Money value={100_090_000n} short />)).toContain("GHS 10.01");
    // B2-7a: consumer GHS amounts always show two decimals.
    expect(renderToStaticMarkup(<Money value={100_090_000n} />)).toContain("GHS 10.01");
    expect(renderToStaticMarkup(<KghsNote />)).toContain("1 KGHS = GHS 1");
  });
  it("never uses the GH₵ sign in our code, anchor page or stellar.toml", () => {
    const hits = [...files(webSrc), ...files(anchorSrc), ...files(templates)]
      .filter((f) => !f.endsWith("labels.test.tsx"))
      .filter((f) => readFileSync(f, "utf8").includes("GH₵"));
    expect(hits).toEqual([]);
  });
  it("shows KGHS amounts only on the wallet, top-up and transaction-detail screens", () => {
    const allowed = ["Wallet.tsx", "Commuter.tsx", "Onboarding.tsx", "Ops.tsx", "display.ts", "ui.tsx"];
    const offenders = files(webSrc)
      .filter((f) => /\.(tsx?)$/.test(f) && !/\.test\./.test(f))
      .filter((f) => /KGHS (\$\{|\{|\d)/.test(readFileSync(f, "utf8")))
      .filter((f) => !allowed.some((a) => f.endsWith(a)));
    expect(offenders).toEqual([]);
  });
});
