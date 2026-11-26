import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";

const out = "/opt/cursor/artifacts";
mkdirSync(out, { recursive: true });
const hashes = {};

const browser = await chromium.launch({
  executablePath: "/usr/local/bin/google-chrome",
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const page = await browser.newPage({
  viewport: { width: 375, height: 812 },
  deviceScaleFactor: 2,
});
page.setDefaultTimeout(150000);
page.on("pageerror", (error) => console.log("pageerror", error.message));

async function shot(name) {
  await page.screenshot({ path: `${out}/${name}.png`, fullPage: true });
  console.log("shot", name);
}

async function txHash() {
  const href = await page.locator("[data-testid=tx-hash]").last().getAttribute("href");
  const hash = href?.split("/").pop() ?? "";
  console.log("tx", hash);
  return hash;
}

const card = "1002";

await page.goto("http://127.0.0.1:5173/", { waitUntil: "domcontentloaded" });
await page.getByRole("heading", { name: "Bus, train, and taxi" }).waitFor();
await shot("01-landing");

await page.getByTestId("role-commuter").click();
await page.getByTestId("balance").waitFor();
await page.getByTestId("card-input").fill(card);
await page.getByTestId("card-switch").click();
await page.getByTestId("topup").click();
await page.getByText("Added 50 KGHS").waitFor();
hashes.topUp = await txHash();
await page.getByTestId("balance").getByText("50.00").waitFor();
await shot("02-commuter");

await page.goto("http://127.0.0.1:5173/validator");
await page.getByTestId("mode-bus").click();
await page.getByTestId("km").fill("3");
await page.getByTestId("card-manual").fill(card);
await page.getByTestId("tap-submit").click();
await page.getByTestId("receipt-fare").getByText("5.00").waitFor();
await page.getByTestId("receipt-cap").getByText("15.00").waitFor();
hashes.bus = await txHash();
await shot("03-validator-bus");

await page.getByTestId("mode-train").click();
await page.getByTestId("tap-submit").click();
await page.getByTestId("receipt-discount").getByText("Applied").waitFor();
await page.getByTestId("receipt-fare").getByText("4.00").waitFor();
await page.getByTestId("receipt-cap").getByText("11.00").waitFor();
hashes.train = await txHash();
await shot("04-validator-train");

await page.goto("http://127.0.0.1:5173/driver");
await page.getByTestId("pay-card").fill(card);
await page.getByTestId("simulate").click();
await page.getByTestId("quote").getByText("21.60").waitFor();
await page.getByText("all or nothing").waitFor();
await shot("05-driver-quote");

await page.getByTestId("pay").click();
await page.getByText("daily fare cap").waitFor();
await shot("06-driver-cap");

await page.getByLabel("Metres").fill("300");
await page.getByLabel("Wait seconds").fill("0");
await page.getByTestId("quote").getByText("10.90").waitFor();
await page.getByTestId("pay").click();
await page.getByTestId("payout").waitFor();
hashes.taxi = await txHash();
await shot("07-driver-payout");

await page.getByTestId("withdraw").click();
await page.getByText("Withdrew").waitFor();
hashes.withdraw = await txHash();
await page.getByTestId("pending").getByText("0.00").waitFor();
await shot("08-driver-withdraw");

await page.getByTestId("momo").click();
await page.getByTestId("momo-modal").getByText("This is a mock").waitFor();
await shot("09-driver-momo");

await page.goto("http://127.0.0.1:5173/commuter");
await page.getByTestId("card-input").fill(card);
await page.getByTestId("card-switch").click();
await page.getByText("Transfer discount").waitFor();
await shot("10-commuter-history");

writeFileSync(`${out}/wave2-hashes.json`, JSON.stringify(hashes, null, 2));
console.log(JSON.stringify(hashes, null, 2));
await browser.close();
