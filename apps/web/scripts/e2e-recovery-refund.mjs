// Screenshots of the recovery field and the ops refund button.
// The preview query is dev-only (import.meta.env.DEV). It shows the real
// controls without a passkey. A console error or a page error fails this script.
//   BASE=http://127.0.0.1:5173 node apps/web/scripts/e2e-recovery-refund.mjs
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const BASE = process.env.BASE ?? "http://127.0.0.1:5173";
const OUT = process.env.SHOTS ?? "/opt/cursor/artifacts";
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? "/usr/bin/google-chrome",
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const errors = [];

async function shoot(name, width, path, ready, after) {
  const context = await browser.newContext({
    viewport: { width, height: width < 700 ? 900 : 800 },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  page.on("pageerror", (err) => errors.push(`${name} pageerror ${err.message}`));
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const text = msg.text();
    if (/favicon|Download the React DevTools/i.test(text)) return;
    errors.push(`${name} console ${text.slice(0, 400)}`);
  });
  const response = await page.goto(`${BASE}${path}`, { waitUntil: "domcontentloaded", timeout: 30000 });
  if (!response || response.status() >= 400) errors.push(`${name} http ${response?.status()}`);
  await page.getByTestId(ready).waitFor({ timeout: 20000 });
  if (after) await after(page);
  await page.getByTestId(ready).scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
  console.log(`shot ${OUT}/${name}.png`);
  await context.close();
}

await shoot("wallet-recovery-desktop", 1280, "/wallet?preview=recovery", "recovery-address");
await shoot("wallet-recovery-mobile", 390, "/wallet?preview=recovery", "recovery-address");
await shoot("wallet-recovery-blocked-desktop", 1280, "/wallet?preview=recovery-blocked", "recovery-blocked");
await shoot("wallet-recovery-blocked-mobile", 390, "/wallet?preview=recovery-blocked", "recovery-blocked");
await shoot("wallet-recovery-invalid-desktop", 1280, "/wallet?preview=recovery", "recovery-address", async (page) => {
  await page.getByTestId("recovery-address").fill("not-an-address");
  await page.getByTestId("recovery-invalid").waitFor();
});
await shoot("ops-refund-desktop", 1280, "/ops?preview=refund", "desk-refund");
await shoot("ops-refund-mobile", 390, "/ops?preview=refund", "desk-refund");

await browser.close();
if (errors.length > 0) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log("console clean");
