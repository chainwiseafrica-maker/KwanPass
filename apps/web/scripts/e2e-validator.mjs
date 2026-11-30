// E2E: validator page with this phone's device key. Phase 1 prints the device
// address (register it with register_validator). Phase 2 charges a card through
// the relay twice: the second call reuses the same client_seq -> Duplicate.
//   STATE=/tmp/val-state.json node scripts/e2e-validator.mjs [register|tap] [card]
import { chromium } from "playwright";
import { existsSync } from "node:fs";

const BASE = process.env.BASE ?? "http://localhost:5180";
const STATE = process.env.STATE ?? "/tmp/val-state.json";
const [phase = "register", card = "5002"] = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const context = await browser.newContext({ viewport: { width: 420, height: 900 }, storageState: existsSync(STATE) ? STATE : undefined });
const page = await context.newPage();
await page.goto(`${BASE}/validator`);
await page.getByTestId("present-tap").click();
const panel = page.getByTestId("nfc-panel");
await panel.waitFor({ timeout: 30000 });
await page.waitForTimeout(3000);
const addr = await page.evaluate(() => {
  const s = localStorage.getItem("kwanpass.device.v1");
  return s;
});
const text = await panel.innerText();
const m = /register_validator\) for address (G[A-Z2-7]{55})/.exec(text);
if (phase === "register") {
  console.log("device:", m ? m[1] : "(already registered)", addr ? "" : "no key");
  await context.storageState({ path: STATE });
} else {
  await page.getByTestId("present-type").click();
  await page.getByTestId("card-manual").fill(card);
  await page.getByTestId("present-tap").click();
  await panel.getByTestId("sponsored-tap").click();
  await panel.locator(".banner").first().waitFor({ timeout: 90000 });
  console.log("tap:", (await panel.locator(".banner").first().innerText()).replace(/\s+/g, " "));
  await page.screenshot({ path: "/tmp/e2e-validator.png", fullPage: true });
}
await browser.close();
