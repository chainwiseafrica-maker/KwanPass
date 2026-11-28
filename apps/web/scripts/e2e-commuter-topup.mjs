// E2E: Commuter top-up through the real SEP-24 anchor window (Paystack test MoMo).
//   node scripts/e2e-commuter-topup.mjs [card]
import { chromium } from "playwright";
const BASE = process.env.BASE ?? "http://localhost:5180";
const card = process.argv[2] ?? "5013";
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const context = await browser.newContext({ viewport: { width: 420, height: 1000 } });
const page = await context.newPage();
page.on("pageerror", (e) => console.log("pageerror", e.message));
await page.goto(`${BASE}/commuter`);
await page.getByText("Use another card").click();
await page.getByTestId("card-input").fill(card);
await page.getByTestId("card-switch").click();
await page.getByTestId("balance").waitFor();
const [popup] = await Promise.all([page.waitForEvent("popup"), page.getByTestId("topup").click()]);
await popup.waitForLoadState();
await popup.waitForSelector("#go", { timeout: 60000 });
await popup.fill("#phone", "0551234987");
await popup.fill("#email", "rider@example.com");
await popup.click("#go");
await popup.waitForFunction(() => /KGHS sent on Stellar/.test(document.body.innerText), null, { timeout: 120000 });
console.log("anchor:", (await popup.innerText("body")).split("\n").filter((l) => /KGHS sent/.test(l))[0]);
await page.getByText(/^Added GHS/).first().waitFor({ timeout: 120000 });
console.log("commuter:", await page.getByTestId("balance").innerText());
await page.screenshot({ path: "/tmp/e2e-commuter.png", fullPage: true });
await browser.close();
