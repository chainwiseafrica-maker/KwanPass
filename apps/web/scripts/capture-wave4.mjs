import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const out = "/opt/cursor/artifacts";
mkdirSync(out, { recursive: true });
const card = process.env.WAVE4_CARD || "1005";
const base = process.env.WAVE4_BASE || "http://127.0.0.1:5173";

const browser = await chromium.launch({
  executablePath: "/usr/bin/google-chrome",
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});

const page = await browser.newPage({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
});
page.setDefaultTimeout(180000);

async function shot(name) {
  const file = `${out}/wave4-${name}.png`;
  await page.screenshot({ path: file, fullPage: true });
  console.log("shot", file);
}

await page.goto(`${base}/commuter`, { waitUntil: "domcontentloaded" });
await page.getByTestId("card-input").fill(card);
await page.getByTestId("card-switch").click();
await page.getByTestId("balance").getByText("KGHS").waitFor();
await page.getByTestId("method-momo").click();
await page.getByRole("button", { name: "20" }).click();
await page.getByTestId("topup").click();
const frame = page.frameLocator("[data-testid=sandbox-frame]");
await frame.getByText("SANDBOX / TEST").waitFor();
await shot("01-topup-momo");
await frame.getByTestId("sandbox-phone").fill("0244123456");
await frame.getByTestId("sandbox-approve").click();
await page.getByText(`Added 20 KGHS`).waitFor();
await page.getByTestId("tx-hash").waitFor();
await shot("02-balance-confirmed");
const topupHref = await page.getByTestId("tx-hash").getAttribute("href");
console.log("topup", topupHref);

await page.goto(`${base}/driver`, { waitUntil: "domcontentloaded" });
await page.getByTestId("simulate").click();
await page.getByTestId("quote").getByText("21.60").waitFor();
await page.getByTestId("pay-card").fill(card);
await page.getByTestId("pay").click();
await page.getByTestId("payout").waitFor();
await page.getByTestId("cashout-phone").fill("0244123456");
await page.getByTestId("momo").click();
await page.getByTestId("cashout-receipt").waitFor();
await page.getByTestId("payout-ref").waitFor();
await shot("03-cashout-receipt");
const cashHref = await page.getByTestId("cashout-receipt").getByTestId("tx-hash").getAttribute("href");
console.log("cashout", cashHref);

await browser.close();
