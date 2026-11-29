// E2E on testnet with a virtual WebAuthn authenticator (Chrome DevTools Protocol):
// passkey wallet creation (Smart Account Kit via the relay), card linking with the
// card proof, SEP-24 top-up through the KwanPass anchor + Paystack test MoMo,
// passkey-signed owner_withdraw and owner_block_card.
//   BASE=http://localhost:5180 CARD=5003 PROOF=... node scripts/e2e-wallet.mjs
import { chromium } from "playwright";

const BASE = process.env.BASE ?? "http://localhost:5180";
const CARD = process.env.CARD ?? "5003";
const PROOF = process.env.PROOF;
const shots = process.env.SHOTS ?? "/tmp/e2e-wallet";
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const context = await browser.newContext({ viewport: { width: 420, height: 900 } });
const page = await context.newPage();
page.on("console", (m) => { if (m.type() === "error") console.log("[console]", m.text().slice(0, 300)); });
const cdp = await context.newCDPSession(page);
await cdp.send("WebAuthn.enable");
await cdp.send("WebAuthn.addVirtualAuthenticator", {
  options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
});

const step = async (name, fn) => {
  const t = Date.now();
  try {
    await fn();
    console.log(`ok   ${name} (${((Date.now() - t) / 1000).toFixed(1)}s)`);
  } catch (e) {
    await page.screenshot({ path: `${shots}-fail.png`, fullPage: true });
    console.log(`FAIL ${name}: ${e.message}`);
    const banner = await page.locator(".banner").allInnerTexts().catch(() => []);
    console.log("banners:", banner);
    await browser.close();
    process.exit(1);
  }
};
const lastBanner = async () => (await page.locator(".banner").last().innerText()).replace(/\s+/g, " ");
const lastHash = async () => {
  const href = await page.locator("[data-testid=tx-hash]").last().getAttribute("href");
  return href?.split("/tx/")[1];
};

await step("open /wallet", async () => {
  await page.goto(`${BASE}/wallet`);
  await page.getByTestId("create-wallet").waitFor({ timeout: 30000 });
});
await step("create passkey wallet (deploy via relay)", async () => {
  await page.getByTestId("create-wallet").click();
  await page.getByTestId("wallet-address").waitFor({ timeout: 120000 });
  console.log("     wallet:", await page.getByTestId("wallet-address").innerText(), "deploy tx:", await lastHash().catch(() => null));
});
await step("enter card + link with proof (bind_card via gateway)", async () => {
  await page.getByTestId("wallet-card").fill(CARD);
  await page.getByTestId("wallet-proof").fill(PROOF);
  await page.getByTestId("link-card").click();
  await page.getByText(`Card ${CARD} now belongs to your wallet.`).waitFor({ timeout: 90000 });
  console.log("     bind tx:", await lastHash());
});
await step("SEP-24 top-up GHS 20 (Paystack test MoMo in popup)", async () => {
  await page.getByTestId("topup-amount").fill("20.00");
  const popupP = page.waitForEvent("popup");
  await page.getByTestId("topup-start").click();
  const popup = await popupP;
  await popup.waitForURL(/sep24\/interactive/, { timeout: 60000 });
  await popup.locator("#go").waitFor();
  await popup.screenshot({ path: `${shots}-sep24.png`, fullPage: true });
  await popup.locator("#go").click();
  await popup.locator("#done-h").waitFor({ state: "visible", timeout: 120000 });
  console.log("     anchor page: Top-up sent, KGHS tx", await popup.locator("#d-hash").getAttribute("data-tx"));
  await popup.screenshot({ path: `${shots}-sep24-done.png`, fullPage: true });
  await page.getByText("Top-up of KGHS 20.00 completed").waitFor({ timeout: 180000 });
  console.log("     balance:", await page.getByTestId("wallet-balance").innerText());
});
await step("move KGHS 2 back to the wallet (owner_withdraw, passkey)", async () => {
  await page.locator("input[placeholder]").filter({ hasNot: page.getByTestId("wallet-proof") }).last();
  await page.getByLabel("Move balance to my wallet (KGHS)").fill("2.00");
  await page.getByRole("button", { name: "Move to wallet" }).click();
  await page.getByText("Moved KGHS 2.00").waitFor({ timeout: 120000 });
  console.log("     withdraw tx:", await lastHash(), "balance:", await page.getByTestId("wallet-balance").innerText());
});
await step("freeze card (owner_block_card, passkey)", async () => {
  await page.getByTestId("freeze-card").click();
  await page.getByText("Card frozen.").waitFor({ timeout: 120000 });
  console.log("     freeze tx:", await lastHash());
});
await page.screenshot({ path: `${shots}-final.png`, fullPage: true });
console.log("final banner:", await lastBanner());
await browser.close();
