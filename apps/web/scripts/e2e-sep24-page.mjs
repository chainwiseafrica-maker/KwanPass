// E2E for the SEP-24 interactive top-up page, against a deployed (or local) anchor business server.
// The page is opened exactly as the app does: the gateway authenticates the pool with the anchor
// (SEP-10) and starts a real interactive deposit; then a Paystack TEST-mode MoMo payment is made.
//   GATEWAY=https://kwanpass-gateway-qns7.onrender.com CARD=7372102 AMOUNT=20 PREFIX=after \
//   OUT=docs/screenshots/sep24 AXE=/path/to/axe.min.js node scripts/e2e-sep24-page.mjs
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { chromium } from "playwright";

const GATEWAY = process.env.GATEWAY ?? "http://localhost:8795";
const CARD = process.env.CARD ?? "7372102";
const AMOUNT = process.env.AMOUNT ?? "20";
const PREFIX = process.env.PREFIX ?? "after";
const OUT = process.env.OUT ?? "/tmp/sep24-shots";
const PAY = process.env.PAY !== "0";
mkdirSync(OUT, { recursive: true });
const out = { gateway: GATEWAY, card: CARD, amount: AMOUNT, axe: {} };

const res = await fetch(`${GATEWAY}/api/topups/sep24`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ card: CARD, amount: AMOUNT }) });
const start = (await res.json()).data;
if (!start?.url) throw new Error(`could not start SEP-24: ${res.status}`);
out.sep24Id = start.id;
console.log("sep24 transaction", start.id);

const browser = await chromium.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const axeSrc = process.env.AXE ? readFileSync(process.env.AXE, "utf8") : null;
async function axe(page, label) {
  if (!axeSrc) return;
  if (!(await page.evaluate(() => Boolean(window.axe)))) await page.evaluate(axeSrc);
  const r = await page.evaluate(() => window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } }));
  out.axe[label] = r.violations.map((v) => `${v.id}(${v.nodes.length}): ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
  console.log(`axe ${label}: ${r.violations.length ? out.axe[label].join("; ") : "no violations"}`);
}

// Desktop capture of the untouched page (a second look at the same link: the page only reads state).
const desk = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const csp = [];
desk.on("console", (m) => /Content Security Policy|Refused to/i.test(m.text()) && csp.push(m.text()));
await desk.goto(start.url, { waitUntil: "networkidle" });
await desk.waitForSelector("#go", { timeout: 90000 });
await desk.screenshot({ path: `${OUT}/${PREFIX}-desktop-form.png`, fullPage: true });
await axe(desk, "desktop form");
await desk.close();

const ctx = await browser.newContext({ viewport: { width: 420, height: 860 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
page.on("console", (m) => /Content Security Policy|Refused to/i.test(m.text()) && csp.push(m.text()));
page.on("pageerror", (e) => console.log("pageerror", e.message));
await page.goto(start.url, { waitUntil: "networkidle" });
await page.waitForSelector("#go");
out.title = await page.title();
await page.screenshot({ path: `${OUT}/${PREFIX}-mobile-form.png`, fullPage: true });
await axe(page, "mobile form");
if (process.env.VALIDATION !== "0") {
  // inline validation: a bad number and email must be explained, and nothing is requested from Paystack
  await page.fill("#phone", "12");
  await page.fill("#email", "nope");
  await page.click("#go");
  await page.waitForSelector("#phone-err:not([hidden])");
  await page.screenshot({ path: `${OUT}/${PREFIX}-mobile-validation.png`, fullPage: true });
  await axe(page, "mobile validation");
}
await page.fill("#phone", "0551234987");
await page.fill("#email", "rider@example.com");
await page.screenshot({ path: `${OUT}/${PREFIX}-mobile-filled.png`, fullPage: true });
if (PAY) {
  await page.click("#go");
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${OUT}/${PREFIX}-mobile-progress.png`, fullPage: true });
  await page.locator("#done-h").waitFor({ state: "visible", timeout: 240000 });
  await page.waitForTimeout(900);
  const tx = await page.locator("#d-hash").getAttribute("data-tx");
  out.stellarTx = tx;
  // The hash the page shows must be a real, successful testnet payment to this card's memo.
  const hz = await (await fetch(`${process.env.HORIZON_URL ?? "https://horizon-testnet.stellar.org"}/transactions/${tx}`)).json();
  out.horizon = { successful: hz.successful, memo: hz.memo, ledger: hz.ledger, created_at: hz.created_at };
  console.log("horizon", JSON.stringify(out.horizon));
  await page.screenshot({ path: `${OUT}/${PREFIX}-mobile-success.png`, fullPage: true });
  await axe(page, "mobile success");
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.screenshot({ path: `${OUT}/${PREFIX}-desktop-success.png`, fullPage: true });
  console.log("stellar tx", tx);
}
out.csp = csp;
console.log("csp violations:", csp.length);
writeFileSync(`${OUT}/${PREFIX}-result.json`, JSON.stringify(out, null, 2));
await browser.close();
