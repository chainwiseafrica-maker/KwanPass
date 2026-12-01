// E2E: the Validator page's own Charge button (device key + relay) online, then the
// offline queue replayed with tap_batch signed by the same device key.
//   STATE=/tmp/val-state.json node scripts/e2e-validator-main.mjs [card]
import { chromium } from "playwright";
const BASE = process.env.BASE ?? "http://localhost:5180";
const STATE = process.env.STATE ?? "/tmp/val-state.json";
const card = process.argv[2] ?? "5005";
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const context = await browser.newContext({ viewport: { width: 420, height: 1200 }, storageState: STATE });
const page = await context.newPage();
page.on("pageerror", (e) => console.log("pageerror", e.message));
await page.goto(`${BASE}/validator`);
await page.getByTestId("tap-submit").waitFor({ timeout: 30000 });
await page.waitForTimeout(3000);
await page.getByTestId("card-manual").fill(card);
await page.getByTestId("tap-submit").click();
await page.getByTestId("receipt").waitFor({ timeout: 90000 });
console.log("online tap:", (await page.getByTestId("receipt").innerText()).replace(/\s+/g, " "));
const hash = await page.getByTestId("receipt").locator("a").first().getAttribute("href");
console.log("tx:", hash);
await page.getByRole("button", { name: "Done" }).click();
// Offline: refresh the snapshot while online, go offline, queue two taps, come back, auto-sync via tap_batch.
await page.getByTestId("more-tools").click();
await page.getByTestId("snapshot-cards").fill(`${card},5012`);
await page.getByTestId("snapshot-refresh").click();
await page.getByTestId("snapshot-time").filter({ hasNotText: "No snapshot" }).waitFor({ timeout: 60000 });
await page.getByTestId("offline-toggle").click();
for (let i = 0; i < 2; i += 1) {
  await page.getByTestId("card-manual").fill(i === 0 ? card : "5012");
  await page.getByTestId("tap-submit").click();
  await page.getByRole("button", { name: "Done" }).click().catch(() => {});
  await page.getByTestId("outbox-count").filter({ hasText: `${i + 1} pending` }).waitFor({ timeout: 20000 }).catch(async (e) => { await page.screenshot({ path: "/tmp/e2e-fail.png", fullPage: true }); console.log((await page.getByTestId("receipt").innerText().catch(() => "no receipt")).replace(/\s+/g, " ")); throw e; });
}
console.log("queued:", await page.getByTestId("outbox-count").innerText());
await page.getByTestId("offline-toggle").click();
await page.getByTestId("outbox-count").filter({ hasText: "0 pending" }).waitFor({ timeout: 120000 });
console.log("synced:", await page.getByTestId("outbox-count").innerText());
const link = page.locator('a[href*="stellar.expert"]').last();
console.log("batch tx:", await link.getAttribute("href"));
await page.screenshot({ path: "/tmp/e2e-validator-main.png", fullPage: true });
await browser.close();
