import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { ONBOARDING_KEY } from "../onboarding";
import type { SignIn } from "../signin";
import { OnboardingPage } from "./Onboarding";
import { SignInPanel } from "./SignInPanel";

const noop = async () => null;
function auth(patch: Partial<SignIn> = {}): SignIn {
  return {
    signer: null, busy: null, error: null, noPasskey: false, passkeyReady: true,
    signInPasskey: noop, createPasskey: noop, connectExternal: noop, signOut: async () => undefined,
    ...patch,
  } as SignIn;
}

describe("SignInPanel", () => {
  it("offers passkey first and keeps another sign-in as an alternative for drivers", () => {
    const html = renderToStaticMarkup(<SignInPanel auth={auth()} title="Driver sign-in" who="driver" passkeyName="d" allowWallet />);
    expect(html).toContain("Sign in with passkey");
    expect(html).toContain("Use a Stellar app instead");
    expect(html).not.toMatch(/\b(wallets?|device key|anchor)\b/i);
    expect(html.indexOf("signin-passkey")).toBeLessThan(html.indexOf("signin-other"));
    expect(html).toContain('id="signin-driver"');
  });
  it("asks to create a passkey when the device has none", () => {
    const html = renderToStaticMarkup(<SignInPanel auth={auth({ noPasskey: true })} title="t" who="driver" passkeyName="d" />);
    expect(html).toContain("Create a passkey");
    expect(html).not.toContain("Sign in with passkey");
  });
  it("shows who is signed in and how fees are paid", () => {
    const address = "CCVRN7ZHMKUHSHXNPSYOFRMVRMX4GHEF5UGMU6DB3HF4CZMIG4AUTPED";
    const passkey = renderToStaticMarkup(<SignInPanel auth={auth({ signer: { kind: "passkey", address } })} title="t" who="driver" passkeyName="d" />);
    expect(passkey).toContain("Passkey");
    expect(passkey).toContain("Signed in");
    expect(passkey).not.toContain(address);
    expect(passkey).toContain("KwanPass pays the network fee");
    expect(passkey).not.toMatch(/\b(wallets?|device key|anchor)\b/i);
    const wallet = renderToStaticMarkup(<SignInPanel auth={auth({ signer: { kind: "wallet", address } })} title="t" who="operator" passkeyName="d" />);
    expect(wallet).toContain("pays the fee in XLM");
  });
});

describe("OnboardingPage", () => {
  it("starts by asking rider or driver, with Testnet labelled", () => {
    const html = renderToStaticMarkup(<MemoryRouter><OnboardingPage /></MemoryRouter>);
    expect(html).toContain("Get your KwanPass");
    expect(html).toContain("I&#x27;m riding");
    expect(html).toContain("I drive a taxi");
    expect(html).toContain('href="/staff"');
    expect(html).toContain("Testnet");
    expect(html).toContain("No real money moves.");
    expect(html).not.toContain("055 123 4987");
    expect(html).not.toMatch(/\b(wallets?|device key|anchor)\b/i);
  });

  it("keeps the test payment numbers once the first-top-up check is verified", () => {
    const store = new Map<string, string>([
      [ONBOARDING_KEY, JSON.stringify({ role: "rider", wallet: "C1", card: "1001", cardSeen: true, phone: "0241234567" })],
    ]);
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: () => undefined,
      removeItem: () => undefined,
    };
    const html = renderToStaticMarkup(<MemoryRouter><OnboardingPage /></MemoryRouter>);
    expect(html).toContain("Test payment details");
    expect(html).toContain("055 123 4987");
    expect(html).toContain("4084 0840 8408 4081");
    expect(html).toContain("Pay GHS 20");
  });
});
