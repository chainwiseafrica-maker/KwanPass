// E2E on Stellar Testnet: an operator with no Stellar wallet. Passkey sign-in (creates a
// smart account via the relay), the back office grants the scoped ops role on-chain
// (FareEngine.set_ops through /api/ops/enrol with an invite code), then the fraud desk
// blocks and unblocks a card and switches a validator off and on, each signed by the
// passkey and fee-sponsored by the relay.
//   OPS_INVITE_CODE=... CARD=7794266 node scripts/e2e-ops-passkey.mjs
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";

const BASE = process.env.BASE ?? "http://localhost:5180";
const SHOTS = process.env.SHOTS ?? "/tmp/ops";
const CARD = process.env.CARD;
const CODE = process.env.OPS_INVITE_CODE;
if (!CARD || !CODE) throw new Error("set CARD and OPS_INVITE_CODE");
mkdirSync(SHOTS, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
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
const desk = () => page.getByTestId("ops-desk");
const lastHash = async () => (await desk().locator("[data-testid=tx-hash]").last().getAttribute("href")).split("/tx/")[1];
const waitBanner = async (text) => desk().locator(".banner", { hasText: text }).waitFor({ timeout: 150000 });

await step("open /ops and sign in with a new passkey", async () => {
  await page.goto(`${BASE}/ops`);
  await page.getByTestId("signin-passkey").waitFor({ timeout: 30000 });
  await page.getByTestId("signin-passkey").click();
  await page.getByTestId("create-passkey").waitFor({ timeout: 60000 });
  await page.getByTestId("create-passkey").click();
  await page.getByTestId("signed-in").waitFor({ timeout: 150000 });
  out.ops = (await page.getByTestId("signer-address").getAttribute("href")).split("/contract/")[1];
  console.log("     ops wallet", out.ops);
  await page.getByTestId("ops-no-role").waitFor({ timeout: 60000 });
  await desk().scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${SHOTS}/1-no-role.png`, fullPage: true });
  await axe("no role");
});
await step("grant the scoped ops role (set_ops by the back office)", async () => {
  await page.getByTestId("ops-invite").fill(CODE);
  await page.getByTestId("ops-enrol").click();
  await waitBanner("Ops role granted");
  out.grantTx = await lastHash();
  console.log("     set_ops", out.grantTx);
  await page.getByTestId("desk-card").waitFor();
});
await step(`block card ${CARD} (ops_set_card_blocked, passkey)`, async () => {
  await page.getByTestId("desk-card").fill(CARD);
  await page.getByTestId("desk-card-status").filter({ hasText: "Active" }).waitFor({ timeout: 30000 });
  await page.getByTestId("desk-block").click();
  await waitBanner(`Card ${CARD} blocked`);
  out.blockTx = await lastHash();
  console.log("     block", out.blockTx);
  await desk().scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${SHOTS}/2-blocked.png`, fullPage: true });
});
await step("unblock it again", async () => {
  await page.getByTestId("desk-unblock").click();
  await waitBanner(`Card ${CARD} unblocked`);
  out.unblockTx = await lastHash();
  console.log("     unblock", out.unblockTx);
});
await step("switch the validator off and back on (ops_set_validator_active, passkey)", async () => {
  await page.getByTestId("desk-validator-status").filter({ hasText: /^On\./ }).waitFor({ timeout: 30000 });
  await page.getByTestId("desk-validator-toggle").click();
  await waitBanner("Validator switched off");
  out.validatorOffTx = await lastHash();
  await page.getByTestId("desk-validator-status").filter({ hasText: /^Off\./ }).waitFor({ timeout: 30000 });
  await page.getByTestId("desk-validator-toggle").click();
  await waitBanner("Validator switched on");
  out.validatorOnTx = await lastHash();
  console.log("     validator off", out.validatorOffTx, "on", out.validatorOnTx);
  await page.getByTestId("desk-validator-status").filter({ hasText: /^On\./ }).waitFor({ timeout: 30000 });
  await desk().scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${SHOTS}/3-desk.png`, fullPage: true });
  await axe("fraud desk");
});
writeFileSync(`${SHOTS}/result.json`, JSON.stringify(out, null, 2));
console.log(JSON.stringify(out));
await browser.close();
