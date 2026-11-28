// E2E on Stellar Testnet: first-run onboarding with a virtual WebAuthn authenticator.
// Zero -> passkey smart wallet (Smart Account Kit, deployed via the relay) -> virtual card
// bound on-chain (gateway /api/cards/issue -> bind_card) -> first top-up through the
// KwanPass SEP-24 anchor with Paystack's test MoMo -> card credited (top_up_ref).
//   BASE=http://localhost:5180 SHOTS=/tmp/onboard node scripts/e2e-onboarding.mjs
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";

const BASE = process.env.BASE ?? "http://localhost:5180";
const SHOTS = process.env.SHOTS ?? "/tmp/onboard";
const AMOUNT = process.env.AMOUNT ?? "20";
mkdirSync(SHOTS, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const page = await context.newPage();
page.on("pageerror", (e) => console.log("[pageerror]", e.message.slice(0, 300)));
const cdp = await context.newCDPSession(page);
await cdp.send("WebAuthn.enable");
await cdp.send("WebAuthn.addVirtualAuthenticator", {
  options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
});
const out = { axe: {} };
// Optional WCAG 2.2 AA scan of each state: AXE=/path/to/axe.min.js
const axe = async (label) => {
  if (!process.env.AXE) return;
  await page.addScriptTag({ path: process.env.AXE });
  const res = await page.evaluate(() => window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } }));
  out.axe[label] = res.violations.map((v) => `${v.id}(${v.nodes.length})`);
  console.log(`     axe ${label}: ${res.violations.length ? out.axe[label].join(", ") : "no violations"}`);
};
const step = async (name, fn) => {
  const t = Date.now();
  try {
    await fn();
    console.log(`ok   ${name} (${((Date.now() - t) / 1000).toFixed(1)}s)`);
  } catch (e) {
    await page.screenshot({ path: `${SHOTS}/fail.png`, fullPage: true });
    console.log(`FAIL ${name}: ${e.message}`);
    console.log("banners:", await page.locator(".banner").allInnerTexts().catch(() => []));
    await browser.close();
    process.exit(1);
  }
};
const progress = () => page.evaluate(() => JSON.parse(localStorage.getItem("kwanpass.onboarding.v1") || "{}"));

await step("open /start (fresh device)", async () => {
  await page.goto(`${BASE}/start`);
  await page.getByTestId("step-wallet").waitFor({ timeout: 30000 });
  await page.getByTestId("testnet-note").waitFor();
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${SHOTS}/1-wallet.png`, fullPage: true });
  await axe("wallet step");
});
await step("create passkey wallet (deploy via relay)", async () => {
  await page.getByTestId("onboard-name").fill("Ama");
  await page.getByTestId("onboard-create").click();
  await page.getByTestId("step-card").waitFor({ timeout: 150000 });
  const p = await progress();
  out.wallet = p.wallet;
  out.walletTx = p.walletTx;
  console.log("     wallet", p.wallet, "tx", p.walletTx);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/2-card.png`, fullPage: true });
  await axe("card step");
});
await step("virtual card bound to the wallet (bind_card)", async () => {
  await page.getByTestId("onboard-issue").click();
  await page.getByTestId("step-topup").waitFor({ timeout: 120000 });
  const p = await progress();
  out.card = p.card;
  out.cardTx = p.cardTx;
  console.log("     card", p.card, "tx", p.cardTx);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/3-topup.png`, fullPage: true });
  await axe("top-up step");
});
await step(`first top-up GHS ${AMOUNT} via SEP-24 anchor + Paystack test MoMo`, async () => {
  if (AMOUNT !== "20") await page.getByRole("button", { name: new RegExp(`^${AMOUNT}`) }).click();
  const [popup] = await Promise.all([page.waitForEvent("popup"), page.getByTestId("onboard-topup").click()]);
  await popup.waitForLoadState();
  await popup.waitForSelector("#go", { timeout: 60000 });
  await popup.setViewportSize({ width: 420, height: 800 });
  await popup.fill("#phone", "0551234987");
  await popup.fill("#email", "rider@example.com");
  await popup.screenshot({ path: `${SHOTS}/4-anchor.png`, fullPage: true });
  await popup.click("#go");
  await page.getByTestId("topup-progress").waitFor({ timeout: 30000 });
  await page.screenshot({ path: `${SHOTS}/4b-topup-progress.png`, fullPage: true });
  await popup.waitForFunction(() => /KGHS sent on Stellar/.test(document.body.innerText), null, { timeout: 180000 });
  await popup.screenshot({ path: `${SHOTS}/5-anchor-done.png`, fullPage: true });
  await page.getByTestId("step-done").waitFor({ timeout: 240000 });
  const p = await progress();
  out.topupTx = p.topupTx;
  await page.getByTestId("onboard-balance").filter({ hasNotText: "…" }).waitFor({ timeout: 30000 });
  out.balance = await page.getByTestId("onboard-balance").innerText();
  console.log("     anchor KGHS payment", p.topupTx, "balance", out.balance);
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${SHOTS}/6-done.png`, fullPage: true });
  await axe("done");
});
await step("open my card on /commuter", async () => {
  await page.getByTestId("onboard-finish").click();
  await page.waitForURL(/\/commuter/);
  await page.getByText(out.card, { exact: true }).first().waitFor({ timeout: 30000 });
  await page.getByTestId("balance").filter({ hasText: "GHS" }).waitFor({ timeout: 60000 });
  out.commuterBalance = (await page.getByTestId("balance").innerText()).replace(/\s+/g, " ");
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${SHOTS}/7-commuter.png` });
});
writeFileSync(`${SHOTS}/result.json`, JSON.stringify(out, null, 2));
console.log(JSON.stringify(out));
await browser.close();
