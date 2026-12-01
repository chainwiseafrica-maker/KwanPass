import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import { ONBOARDING_KEY, type Onboarding } from "../onboarding";
import { App } from "../App";
import { OnboardingPage } from "./Onboarding";

const BANNED = /\b(wallets?|device key|anchor)\b/i;
const store = new Map<string, string>();

beforeEach(() => {
  store.clear();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  };
});

function page(path = "/start", node = <OnboardingPage />) {
  return renderToStaticMarkup(<MemoryRouter initialEntries={[path]}>{node}</MemoryRouter>);
}

function seed(state: Onboarding) {
  store.set(ONBOARDING_KEY, JSON.stringify(state));
}

const driver = {
  fullName: "Ama Mensah",
  phone: "0241234567",
  momo: "0201234567",
  vehicle: "GR 1234-21",
  permit: "TP-10482",
};

describe("onboarding screens", () => {
  it("offers two roles and a staff sign-in", () => {
    const html = page();
    expect(html).toContain("I&#x27;m riding");
    expect(html).toContain("I drive a taxi");
    expect(html).toContain("Staff sign-in");
    expect(html).toContain('href="/staff"');
    expect(html).toContain('data-testid="role-rider"');
    expect(html).toContain('data-testid="role-driver"');
    expect(html).not.toMatch(BANNED);
  });

  it("asks a rider for an optional first name and a phone number", () => {
    seed({ role: "rider" });
    const html = page();
    expect(html).toContain("Create your passkey");
    expect(html).toContain("optional");
    expect(html).toContain("Phone number");
    expect(html).toContain("024 123 4567");
    expect(html).toContain("Create passkey");
    expect(html).toContain('data-testid="step-passkey"');
    expect(html).not.toMatch(BANNED);
  });

  it("shows the card face, the basic tier, and the daily limit before add money", () => {
    seed({ role: "rider", wallet: "C1", card: "7000001", phone: "0241234567", holder: "Ama" });
    const html = page();
    expect(html).toContain("Your card is ready");
    expect(html).toContain('data-testid="tier-basic"');
    expect(html).toContain("Basic");
    expect(html).toContain("GHS 20.00");
    expect(html).toContain("Add money");
    expect(html).toContain("Next: add money");
    expect(html).toContain('data-testid="onboard-add"');
    expect(html).not.toMatch(BANNED);
  });

  it("shows the first top-up and names the Ghana Card check that runs before payment", () => {
    seed({ role: "rider", wallet: "C1", card: "7000001", cardSeen: true, phone: "0241234567" });
    const html = page();
    expect(html).toContain("Pay GHS 20");
    expect(html).toContain("Paystack test payment");
    expect(html).toContain("Ghana Card");
    expect(html).not.toContain('data-testid="kyc-rider-submit"');
    expect(html).not.toContain('type="file"');
    expect(html).not.toMatch(BANNED);
  });

  it("starts the driver path from /driver and keeps a way back", () => {
    const html = page("/driver", <App />);
    expect(html).toContain("Not a driver? Go back");
    expect(html).toContain("Create passkey");
    expect(html).toContain("I already have a passkey");
    expect(html).toContain('data-testid="step-passkey"');
    expect(html).not.toContain("Driver sign-in");
    expect(html).not.toMatch(BANNED);
  });

  it("does not ask a signed-in rider to create a passkey again on /driver", () => {
    seed({ role: "rider", wallet: "CAMA", holder: "Ama Tester", card: "7092083", cardSeen: true, skippedTopUp: true });
    const html = page("/driver", <App />);
    expect(html).toContain("You and your taxi");
    expect(html).toContain('data-testid="driver-fullname"');
    expect(html).not.toContain("Create your passkey");
    expect(html).not.toContain('data-testid="step-passkey"');
  });

  it("collects the driver and the taxi on one screen", () => {
    seed({ role: "driver", wallet: "C1", holder: "Ama Mensah" });
    const html = page();
    expect(html).toContain("You and your taxi");
    expect(html).toContain("Mobile money number");
    expect(html).toContain("Vehicle registration");
    expect(html).toContain("Taxi permit");
    expect(html).toContain("GR 1234-21");
    expect(html).toContain("TP-10482");
    expect(html).toContain('data-testid="driver-fullname"');
    expect(html).toContain("Not a driver? Go back");
    expect(html).not.toMatch(BANNED);
  });

  it("sends the driver to the real identity check before they go online", () => {
    seed({ role: "driver", wallet: "C1", driver });
    const html = page();
    expect(html).toContain('data-kyc-gate="driver-go-online"');
    expect(html).toContain("/verify/driver");
    expect(html).toContain("Ghana Card");
    expect(html).toContain("licence");
    expect(html).toContain("before you go online");
    expect(html).toContain("Not a driver? Go back");
    expect(html).not.toContain('type="file"');
    expect(html).not.toMatch(BANNED);
  });

  it("sets this phone up as the meter after identity is submitted", () => {
    seed({ role: "driver", wallet: "C1", driver, identitySubmitted: true });
    const html = page();
    expect(html).toContain("Set up this phone");
    expect(html).toContain('data-testid="meter-setup"');
    expect(html).toMatch(/Register this phone|Preparing this phone|Use this number|Public enrol is closed/);
    expect(html).toContain("Not a driver? Go back");
    expect(html).not.toMatch(BANNED);
  });

  it("lets a finished driver change role from the role picker", () => {
    seed({ role: "driver", wallet: "C1", driver, identitySubmitted: true, meterReady: true });
    const html = page("/start?change=1");
    expect(html).toContain("I&#x27;m riding");
    expect(html).toContain("I drive a taxi");
    expect(html).not.toContain("Driver sign-in");
  });
});
