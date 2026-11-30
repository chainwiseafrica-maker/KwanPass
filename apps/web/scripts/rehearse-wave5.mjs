import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const base = process.env.PITCH_BASE || "http://127.0.0.1:5173";
const card = process.env.PITCH_CARD || "9401";
const record = process.argv.includes("--record");
const out = "/tmp/kwanpass-shots";
mkdirSync(out, { recursive: true });
mkdirSync("/tmp/kwanpass-video", { recursive: true });

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome",
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});

const mobile = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: record ? 1 : 2,
  recordVideo: record ? { dir: "/tmp/kwanpass-video", size: { width: 390, height: 844 } } : undefined,
});
const page = await mobile.newPage();
page.setDefaultTimeout(180000);
const consoleErrors = [];
page.on("pageerror", (error) => consoleErrors.push(String(error)));
page.on("console", (message) => {
  if (message.type() === "error") consoleErrors.push(message.text());
});
const hashes = { card };

async function caption(text) {
  await page.evaluate((message) => {
    let el = document.getElementById("pitch-caption");
    if (!el) {
      el = document.createElement("div");
      el.id = "pitch-caption";
      el.setAttribute("role", "status");
      el.style.cssText = [
        "position:fixed",
        "left:8px",
        "right:8px",
        "top:8px",
        "z-index:80",
        "background:#083d24",
        "color:#f6f3ea",
        "padding:12px 14px",
        "border-radius:12px",
        "font:600 15px/1.35 Outfit,Segoe UI,sans-serif",
      ].join(";");
      document.body.appendChild(el);
    }
    el.textContent = message;
  }, text);
  if (record) await page.waitForTimeout(1200);
}

async function hold() {
  if (record) await page.waitForTimeout(7000);
}

async function shot(name) {
  const file = `${out}/wave5-${card}-${name}.png`;
  await page.screenshot({ path: file, fullPage: false });
  console.log("shot", file);
}

function hashFrom(href) {
  const match = /\/tx\/([0-9a-f]{64})/i.exec(href || "");
  if (!match) throw new Error(`missing tx hash in ${href}`);
  return match[1];
}

await page.goto(`${base}/commuter`, { waitUntil: "domcontentloaded" });
await caption("One KGHS card for bus, train, and taxi.");
await page.getByTestId("card-input").fill(card);
await page.getByTestId("card-switch").click();
await page.getByTestId("balance").getByText("KGHS").waitFor();
await caption("Top up 50 KGHS with sandbox MoMo.");
await page.getByRole("button", { name: "50", exact: true }).click();
await page.getByTestId("topup").click();
const frame = page.frameLocator("[data-testid=sandbox-frame]");
await frame.getByText("SANDBOX / TEST").waitFor();
await shot("01-momo");
await caption("Approve the test MoMo prompt. No real wallet is charged.");
await frame.getByTestId("sandbox-phone").fill("0244123456");
await frame.getByTestId("sandbox-approve").click();
await page.getByText("Added 50 KGHS").waitFor();
hashes.topup = hashFrom(await page.getByTestId("tx-hash").getAttribute("href"));
await shot("02-topup");
await hold();
console.log("topup", hashes.topup);

await page.goto(`${base}/validator`, { waitUntil: "domcontentloaded" });
await caption("Bus tap. Five cedis, and the daily cap starts at twenty.");
await page.getByTestId("more-tools").click();
await page.getByTestId("mode-bus").click();
await page.getByTestId("km").fill("3");
await page.getByTestId("card-manual").fill(card);
await page.getByTestId("tap-submit").click();
await page.getByTestId("receipt-fare").getByText("5.00").waitFor();
hashes.bus = hashFrom(await page.getByTestId("tx-hash").getAttribute("href"));
await shot("03-bus");
await hold();
console.log("bus", hashes.bus);

await caption("Train tap inside the hour. The contract applies the half fare.");
await page.getByTestId("mode-train").click();
await page.getByTestId("tap-submit").click();
await page.getByTestId("receipt-discount").getByText("Applied").waitFor();
await page.getByTestId("receipt-fare").getByText("4.00").waitFor();
hashes.train = hashFrom(await page.getByTestId("tx-hash").getAttribute("href"));
await shot("04-train");
await hold();
console.log("train", hashes.train);

await page.goto(`${base}/driver`, { waitUntil: "domcontentloaded" });
await caption("Simulate a 3.2 km taxi with four minutes of waiting.");
await page.getByTestId("simulate").click();
await page.getByTestId("quote").getByText("21.60").waitFor();
await page.getByTestId("pay-card").fill(card);
await shot("05-quote");
await hold();
await caption("Charge the card. The driver is paid in this transaction.");
await page.getByTestId("pay").click();
await page.getByTestId("payout").getByText("21.06").waitFor();
hashes.taxi = hashFrom(await page.getByTestId("tx-hash").getAttribute("href"));
await shot("06-payout");
await hold();
console.log("taxi", hashes.taxi);
await caption("Cash out the driver's KGHS. The MoMo receipt is a sandbox.");
await page.getByTestId("cashout-phone").fill("0244123456");
await page.getByTestId("momo").click();
await page.getByTestId("cashout-receipt").waitFor();
hashes.cashout = hashFrom(await page.getByTestId("cashout-receipt").getByTestId("tx-hash").getAttribute("href"));
await page.getByTestId("cashout-receipt").scrollIntoViewIfNeeded();
await shot("07-cashout");
await hold();
console.log("cashout", hashes.cashout);

const mobileVideo = record ? await page.video()?.path() : null;
await mobile.close();

const laptop = await browser.newContext({
  viewport: { width: 1280, height: 800 },
  recordVideo: record ? { dir: "/tmp/kwanpass-video", size: { width: 1280, height: 800 } } : undefined,
});
const ops = await laptop.newPage();
ops.setDefaultTimeout(180000);
ops.on("pageerror", (error) => consoleErrors.push(String(error)));
ops.on("console", (message) => {
  if (message.type() === "error") consoleErrors.push(message.text());
});
await ops.goto(`${base}/ops`, { waitUntil: "domcontentloaded" });
await ops.evaluate((message) => {
  const el = document.createElement("div");
  el.id = "pitch-caption";
  el.style.cssText = "position:fixed;left:16px;right:16px;top:16px;z-index:80;background:#083d24;color:#f6f3ea;padding:14px 16px;border-radius:12px;font:600 20px/1.35 Outfit,Segoe UI,sans-serif;";
  el.textContent = message;
  document.body.appendChild(el);
}, "Ops reads the same ledger: bus, discounted train, and the taxi payout.");
await ops.getByRole("button", { name: "Refresh" }).click();
await ops.getByTestId("ops-feed").getByText(`card ${card}`, { exact: false }).first().waitFor();
await ops.getByTestId("ops-feed").scrollIntoViewIfNeeded();
if (record) await ops.waitForTimeout(8000);
await ops.screenshot({ path: `${out}/wave5-${card}-08-ops.png` });
console.log("shot", `${out}/wave5-${card}-08-ops.png`);
if (consoleErrors.length) console.log("console", JSON.stringify(consoleErrors));
const opsVideo = record ? await ops.video()?.path() : null;
await laptop.close();
await browser.close();

console.log(JSON.stringify({ ...hashes, mobileVideo, opsVideo, consoleErrors }));
