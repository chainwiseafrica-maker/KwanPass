import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";

const out = "/tmp/kwanpass-shots";
mkdirSync(out, { recursive: true });
const hashes = {};
const ride = process.env.WAVE3_CARD || "3301";
const blocked = process.env.WAVE3_BLOCKED || "3302";

const browser = await chromium.launch({
  executablePath: "/usr/local/bin/google-chrome",
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});

async function run(width, height, tag) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: width < 800 ? 2 : 1 });
  page.setDefaultTimeout(180000);
  page.on("pageerror", (error) => console.log("pageerror", error.message));

  async function shot(name) {
    const file = `${tag}-${name}`;
    await page.screenshot({ path: `${out}/${file}.png`, fullPage: true });
    console.log("shot", file);
    return file;
  }

  await page.goto("http://127.0.0.1:5173/commuter", { waitUntil: "domcontentloaded" });
  await page.getByTestId("card-input").fill(ride);
  await page.getByTestId("card-switch").click();
  await page.getByTestId("topup").click();
  await page.getByText("Added 50 KGHS").waitFor();
  hashes[`${tag}TopUp`] = (await page.locator("[data-testid=tx-hash]").last().getAttribute("href"))?.split("/").pop();

  await page.getByTestId("card-input").fill(blocked);
  await page.getByTestId("card-switch").click();
  await page.getByTestId("block").click();
  await page.getByText("is blocked").waitFor();

  await page.evaluate(async () => {
    await new Promise((resolve, reject) => {
      const request = indexedDB.open("kwanpass-validator", 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains("kv")) db.createObjectStore("kv");
      };
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction("kv", "readwrite");
        const store = tx.objectStore("kv");
        store.put(String(Date.now()), "seq:demo-validator");
        tx.oncomplete = () => {
          db.close();
          resolve(null);
        };
        tx.onerror = () => reject(tx.error);
      };
      request.onerror = () => reject(request.error);
    });
  });

  await page.goto("http://127.0.0.1:5173/validator");
  await page.getByTestId("more-tools").click();
  await page.getByTestId("snapshot-cards").fill(`${ride},${blocked}`);
  const before = await page.getByTestId("snapshot-time").innerText();
  await page.getByTestId("snapshot-refresh").click();
  await page.waitForFunction((previous) => {
    const node = document.querySelector("[data-testid=snapshot-time]");
    const button = document.querySelector("[data-testid=snapshot-refresh]");
    return Boolean(node && button && !button.disabled && node.textContent && node.textContent.includes("Saved") && node.textContent !== previous);
  }, before);
  await shot("01-snapshot");

  await page.getByTestId("offline-toggle").check();
  await page.context().setOffline(true);
  await page.getByTestId("link-state").getByText("Offline").waitFor();

  await page.getByTestId("mode-bus").click();
  await page.getByTestId("km").fill("3");
  await page.getByTestId("card-manual").fill(ride);
  await page.getByTestId("tap-submit").click();
  await page.getByTestId("receipt-fare").getByText("5.00").waitFor();
  await page.getByTestId("outbox-count").getByText("1 pending").waitFor();
  const busMs = Number((await page.getByTestId("offline-ms").innerText()).replace(" ms", ""));
  if (!(busMs < 300)) throw new Error(`bus check took ${busMs} ms`);

  await page.getByTestId("mode-train").click();
  await page.getByTestId("tap-submit").click();
  await page.getByTestId("receipt-discount").getByText("Applied").waitFor();
  await page.getByTestId("receipt-fare").getByText("4.00").waitFor();
  await page.getByTestId("outbox-count").getByText("2 pending").waitFor();

  await page.getByTestId("mode-bus").click();
  await page.getByTestId("card-manual").fill(blocked);
  await page.getByTestId("tap-submit").click();
  await page.getByTestId("receipt").getByText("Card blocked").waitFor();
  await page.getByTestId("outbox-count").getByText("2 pending").waitFor();
  await shot("02-offline-queue");

  await page.context().setOffline(false);
  await page.getByTestId("offline-toggle").uncheck();
  await page.getByText("Synced 2 taps, 2 charged.").waitFor({ timeout: 180000 });
  hashes[`${tag}Batch`] = (await page.locator("[data-testid=tx-hash]").last().getAttribute("href"))?.split("/").pop();
  await shot("03-synced");

  await page.getByTestId("resync-batch").click();
  await page.getByTestId("replay-lines").getByText("Duplicate").first().waitFor({ timeout: 180000 });
  await page.getByText("no extra charge").first().waitFor();
  hashes[`${tag}Replay`] = (await page.locator("[data-testid=tx-hash]").last().getAttribute("href"))?.split("/").pop();
  await shot("04-duplicate");

  await page.goto("http://127.0.0.1:5173/ops");
  await page.getByTestId("ops-feed").getByText(`card ${ride}`).first().waitFor({ timeout: 180000 });
  await page.getByTestId("pending-operator").waitFor();
  const pending = await page.getByTestId("pending-operator").innerText();
  if (pending.startsWith("0.00")) throw new Error(`operator pending stayed ${pending}`);
  await shot("05-ops");
  await page.close();
}

await run(390, 844, "mobile");
await run(1280, 800, "laptop");
writeFileSync(`${out}/wave3-hashes.json`, JSON.stringify(hashes, null, 2));
console.log(JSON.stringify(hashes, null, 2));
await browser.close();
