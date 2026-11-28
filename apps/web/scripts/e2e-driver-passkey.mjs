// E2E on Stellar Testnet: a driver with no Stellar wallet. Passkey sign-in (creates a
// Smart Account Kit wallet via the relay), ends a taxi trip (pay_trip signed by the
// passkey, fee paid by the relay), then withdraws the earnings (Settlement.withdraw,
// passkey-signed) to the passkey wallet.
//   CARD=7794266 METRES=500 node scripts/e2e-driver-passkey.mjs
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";

const BASE = process.env.BASE ?? "http://localhost:5180";
const SHOTS = process.env.SHOTS ?? "/tmp/driver";
const CARD = process.env.CARD;
const METRES = process.env.METRES ?? "500";
if (!CARD) throw new Error("set CARD (a funded card id)");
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
    console.log("banners:", await page.locator(".banner, .receipt").allInnerTexts().catch(() => []));
    await browser.close();
    process.exit(1);
  }
};
const hashOf = async (locator) => (await locator.getAttribute("href"))?.split("/tx/")[1];

await step("open /driver signed out", async () => {
  await page.goto(`${BASE}/driver`);
  await page.getByTestId("signin-passkey").waitFor({ timeout: 30000 });
  await page.getByTestId("pay-signin").waitFor();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOTS}/1-signed-out.png`, fullPage: true });
  await axe("signed out");
});
await step("sign in with passkey: none on device, create one (deploy via relay)", async () => {
  await page.getByTestId("signin-passkey").click();
  await page.getByTestId("create-passkey").waitFor({ timeout: 60000 });
  await page.getByTestId("create-passkey").click();
  await page.getByTestId("signed-in").waitFor({ timeout: 150000 });
  out.driver = (await page.getByTestId("signer-address").getAttribute("href")).split("/contract/")[1];
  console.log("     driver wallet", out.driver);
});
await step(`charge card ${CARD} for ${METRES} m (pay_trip, passkey)`, async () => {
  await page.getByTestId("pay-card").fill(CARD);
  await page.getByText("Meter controls").click();
  await page.getByLabel("Metres").fill(METRES);
  await page.getByLabel("Wait seconds").fill("0");
  await page.getByTestId("pay").click();
  await page.getByText("Trip charged").waitFor({ timeout: 150000 });
  out.payTx = await hashOf(page.locator(".receipt [data-testid=tx-hash]").first());
  out.payout = await page.getByTestId("payout").innerText();
  console.log("     pay_trip", out.payTx, "driver receives", out.payout);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOTS}/2-trip-charged.png` });
  await page.keyboard.press("Escape");
});
await step("withdraw earnings to the passkey wallet (Settlement.withdraw, passkey)", async () => {
  await page.getByTestId("pending").filter({ hasNotText: "…" }).waitFor({ timeout: 30000 });
  await page.getByTestId("withdraw").click();
  await page.getByTestId("withdraw-confirm").waitFor({ timeout: 30000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOTS}/3-withdraw-sheet.png` });
  await axe("withdraw sheet");
  await page.getByTestId("withdraw-confirm").click();
  await page.getByTestId("withdraw-done").waitFor({ timeout: 150000 });
  out.withdrawTx = await hashOf(page.getByTestId("withdraw-done").getByTestId("tx-hash"));
  out.withdrawn = await page.locator("#withdraw-title").innerText();
  console.log("    ", out.withdrawn, out.withdrawTx);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/4-withdraw-done.png` });
  await page.getByRole("button", { name: "Done" }).click();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${SHOTS}/5-driver-signed-in.png`, fullPage: true });
  await axe("signed in");
});
writeFileSync(`${SHOTS}/result.json`, JSON.stringify(out, null, 2));
console.log(JSON.stringify(out));
await browser.close();
