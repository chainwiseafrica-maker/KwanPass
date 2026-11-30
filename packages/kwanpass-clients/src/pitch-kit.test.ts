import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const root = new URL("../../../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), "utf8");
const seedModule = new URL("scripts/seed-demo.mjs", root).href;

describe("contract 05 pitch kit", () => {
  it("seed_is_idempotent", async () => {
    const { creditDemoCard } = await import(seedModule);
    const credited = new Set<string>();
    const transactions: string[] = [];
    const client = {
      async simulate({ paymentRef }: { paymentRef: string }) { return !credited.has(paymentRef); },
      async submit({ paymentRef }: { paymentRef: string }) {
        transactions.push(paymentRef);
        credited.add(paymentRef);
        return { credited: true, hash: "a".repeat(64) };
      },
    };
    const credit = { card: "1001", amount: "500000000", paymentRef: "b".repeat(64) };
    expect((await creditDemoCard(client, credit)).status).toBe("credited");
    expect(transactions).toHaveLength(1);
    // A fresh wrapper has no local cache: the chain is the source of truth.
    expect((await creditDemoCard({ ...client }, credit)).status).toBe("already-credited");
    expect(transactions).toHaveLength(1);
  });

  it("demo_script_matches_the_app", () => {
    const script = read("docs/DEMO_SCRIPT.md");
    expect(script).not.toMatch(/sandbox|Demo Control|Pick fresh card/i);
    for (const text of ["Charge tap", "0551234987", "/start", "SEP-24", "pay_trip", "authorize_tap", "/ops", "Withdraw"])
      expect(script).toContain(text);
  });

  it("readme_diagram_matches_the_layout", () => {
    const diagram = read("README.md").match(/```mermaid\n([\s\S]*?)```/)?.[1] ?? "";
    for (const name of ["services/anchor", "services/gateway", "FareEngine", "TaxiTariff", "Settlement"])
      expect(diagram).toContain(name);
    // The anchor pays the FareEngine pool; the gateway observes the payment.
    expect(diagram).toContain("anchor -->|KGHS payment to pool| fare");
    expect(diagram).not.toContain("anchor -->|KGHS to pool| gw");
  });

  it("pitch_names_only_the_lead_criteria", () => {
    const pitch = read("docs/PITCH.md");
    const criteria = pitch.split("## Judging criteria\n")[1]?.split(/\n## /)[0] ?? "";
    expect(criteria.match(/^- /gm)).toHaveLength(4);
    for (const text of [
      "Stellar integration (depth and correct use of Soroban, SEPs, anchors, path payments, and the rest of the stack the product actually uses).",
      "Real-world usefulness and impact for Ghana and Nigeria.",
      "Innovation and novelty.",
      "A working demo.",
      "do not invent other criteria",
      "confirm against the official rules page; the lead owns confirmation",
    ]) expect(criteria).toContain(text);
    expect(pitch).not.toContain("LEAD-FILLS-CRITERIA");
  });

  it("submission_checklist_is_the_owners", () => {
    const checklist = read("docs/SUBMISSION.md");
    expect(checklist.trimEnd()).toMatch(/The owner submits\. Agents do not\.$/);
    expect(checklist).toMatch(/- \[ \] Public GitHub repo/);
  });
});
