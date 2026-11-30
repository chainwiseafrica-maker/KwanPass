import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import { decidePut, GHANA_CARD_OK, limitSentence } from "@kwanpass/clients";
import { DEMO_CARD_KEY } from "../demo-card";
import { KycStatus } from "../kyc-ui";
import { contrastRatio, palette } from "../tokens";
import { CapMeter } from "../ui";
import { CardCodePanel, CommuterPage, RecentActivity } from "./Commuter";
import { WalletPage } from "./Wallet";

const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
const store = new Map<string, string>();

beforeEach(() => {
  store.clear();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  };
});

const now = new Date("2026-12-04T12:00:00.000Z");
const topup = { kind: "topup" as const, amount: 100_000_000n, txHash: "a".repeat(64), at: "2026-11-30T10:00:00.000Z", discounted: false };
const bus = { kind: "bus" as const, amount: 50_000_000n, txHash: "b".repeat(64), at: "2026-11-30T09:00:00.000Z", discounted: false };

describe("card face and desk", () => {
  it("keeps a real card ratio and a visible zero cap", () => {
    expect(css).toContain("aspect-ratio: 1.586 / 1");
    expect(css).toContain("--desk: 65rem");
    expect(css).toMatch(/\.cap-scale\s*\{[^}]*font-size:\s*0\.875rem/);
    expect(css).toContain(".cap-track span.is-zero");
    const empty = renderToStaticMarkup(<CapMeter spent={0n} cap={200_000_000n} />);
    expect(empty).toContain("is-zero");
    expect(empty).toContain("0");
    expect(empty).toContain("GHS 20.00");
  });

  it("offers Check now until the rider is checked, then states the limit", () => {
    const open = renderToStaticMarkup(
      <MemoryRouter>
        <KycStatus customer={null} checkTo="/verify/rider?next=/card&card=7092083" />
      </MemoryRouter>,
    );
    expect(open).toContain("Not checked");
    expect(open).toContain("Check now");
    expect(open).toContain('href="/verify/rider?next=/card&amp;card=7092083"');
    const checked = decidePut(null, { type: "rider", memo: "42", mobile_number: "0240000000", id_number: GHANA_CARD_OK }, now, "c1").customer;
    const done = renderToStaticMarkup(
      <MemoryRouter>
        <KycStatus customer={checked} checkTo="/verify/rider" />
      </MemoryRouter>,
    );
    expect(done).toContain("Checked");
    expect(done).toContain(limitSentence(checked));
    expect(done).not.toContain("Check now");
  });

  it("calls a top-up recent activity and prefers the last ride", () => {
    const onlyTopup = renderToStaticMarkup(
      <MemoryRouter>
        <RecentActivity trips={[topup]} ready />
      </MemoryRouter>,
    );
    expect(onlyTopup).toContain("Recent activity");
    expect(onlyTopup).toContain("Top up");
    expect(onlyTopup).toContain("GHS 10.00");
    expect(onlyTopup).not.toContain("Last ride");
    expect(onlyTopup).toContain('href="/card/trips"');
    expect(onlyTopup).toContain("All trips");

    const withRide = renderToStaticMarkup(
      <MemoryRouter>
        <RecentActivity trips={[topup, bus]} ready />
      </MemoryRouter>,
    );
    expect(withRide).toContain("Bus");
    expect(withRide).toContain("GHS 5.00");
    expect(withRide).not.toContain("GHS 10.00");
  });

  it("presents the card code as a scan panel, not an inline scrap", () => {
    const panel = renderToStaticMarkup(
      <CardCodePanel number="•••• 2083" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" />,
    );
    expect(panel).toContain("Show this at the gate");
    expect(panel).toContain("•••• 2083");
    expect(panel).toContain("refreshes");
    expect(panel).toContain('width="260"');
    expect(css).toMatch(/\.card-code \.qr img\s*\{[^}]*260px/);
    store.set(DEMO_CARD_KEY, "7092083");
    const page = renderToStaticMarkup(
      <MemoryRouter initialEntries={["/card"]}>
        <CommuterPage />
      </MemoryRouter>,
    );
    expect(page).toContain("Show card code");
    expect(page).toContain('aria-expanded="false"');
    expect(page).not.toContain("Show this at the gate");
  });

  it("lays the open card out as a desk with one pay button and a check action", () => {
    store.set(DEMO_CARD_KEY, "7092083");
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={["/card"]}>
        <CommuterPage />
      </MemoryRouter>,
    );
    expect(html).toContain("card-desk");
    expect(html).toContain("Recent activity");
    expect(html).not.toContain("Last ride");
    expect(html).toContain("Check now");
    expect(html).toContain("/verify/rider");
    expect(html).toContain("Paystack test mode");
    expect(html).toContain("Paystack test payment");
    expect(html).toContain('data-testid="topup-kyc"');
    const primaries = [...html.matchAll(/class="([^"]*\bbutton\b[^"]*)"/g)]
      .map((match) => match[1]!)
      .filter((name) => !/\b(secondary|danger)\b/.test(name));
    expect(primaries).toEqual(["button xl wide"]);
  });

  it("paints the selected amount sublabel light on the green chip", () => {
    expect(css).toMatch(/\.amounts button\[aria-pressed="true"\] small\s*\{[^}]*color:\s*#ffffff/);
    expect(contrastRatio(palette.buttonInk, palette.passBg)).toBeGreaterThanOrEqual(4.5);
  });

  it("offers Check now from the wallet", () => {
    store.set("kwanpass.wallet.card", "7092083");
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <WalletPage />
      </MemoryRouter>,
    );
    expect(html).toContain("Check now");
    expect(html).toContain("/verify/rider?next=/wallet");
  });
});
