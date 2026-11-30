/**
 * Premium card shots and checks for /, /card, and /wallet.
 *
 *   pnpm --filter @kwanpass/web exec node scripts/ui-card.mjs
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";

const OUT = new URL("../../../docs/ui-revamp/", import.meta.url).pathname;
const AXE = "/tmp/axe.min.js";
const CHROME = "/usr/local/bin/google-chrome";
const ORIGIN = process.env.KWANPASS_ORIGIN || "http://127.0.0.1:5173";
const WIDTHS = [
  { name: "390", width: 390, height: 844 },
  { name: "1440", width: 1440, height: 900 },
];
const TIERS = ["gold", "silver", "platinum"];

mkdirSync(OUT, { recursive: true });

function webp(png, dest) {
  execFileSync("ffmpeg", ["-y", "-i", png, "-c:v", "libwebp", "-quality", "52", dest], { stdio: "ignore" });
  execFileSync("rm", ["-f", png]);
}

const failures = [];
const report = [];
const browser = await chromium.launch({ executablePath: CHROME, headless: true });

for (const viewport of WIDTHS) {
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    deviceScaleFactor: 1,
    reducedMotion: "reduce",
  });
  await context.addInitScript(() => {
    window.__audit = { cls: 0 };
    localStorage.setItem("kwanpass-demo-card", "10014821");
    localStorage.setItem("kwanpass.onboarding.v1", JSON.stringify({ holder: "Ama Mensah", wallet: "C", card: "10014821", skippedTopUp: true }));
    try {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (!entry.hadRecentInput) window.__audit.cls += entry.value;
        }
      }).observe({ type: "layout-shift", buffered: true });
    } catch { /* observer unsupported */ }
  });
  const page = await context.newPage();
  const consoleErrors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error" && !/favicon/i.test(msg.text())) consoleErrors.push(msg.text().slice(0, 200));
  });
  page.on("pageerror", (error) => consoleErrors.push(String(error).slice(0, 200)));

  async function check(name, path) {
    consoleErrors.length = 0;
    await page.goto(ORIGIN + path, { waitUntil: "domcontentloaded", timeout: 30000 });
    await page.waitForSelector("h1", { timeout: 15000 });
    await page.waitForTimeout(700);
    const png = `${OUT}/${name}-${viewport.name}.png`;
    await page.screenshot({ path: png, animations: "disabled" });
    webp(png, `${OUT}/${name}-${viewport.name}.webp`);
    const cls = await page.evaluate(() => Number((window.__audit?.cls || 0).toFixed(4)));
    await page.addScriptTag({ path: AXE }).catch(() => undefined);
    const axe = await page.evaluate(async () => {
      if (!window.axe) return { critical: 1, serious: 1, ids: ["missing"] };
      const result = await window.axe.run(document, { resultTypes: ["violations"] });
      const ids = [];
      let critical = 0;
      let serious = 0;
      for (const item of result.violations) {
        if (item.impact === "critical") critical += item.nodes.length;
        if (item.impact === "serious") serious += item.nodes.length;
        if (item.impact === "critical" || item.impact === "serious") ids.push(item.id);
      }
      return { critical, serious, ids };
    });
    if (cls >= 0.1) failures.push({ name, width: viewport.name, message: `CLS ${cls}` });
    if (consoleErrors.length) failures.push({ name, width: viewport.name, message: consoleErrors[0] });
    if (axe.critical || axe.serious) failures.push({ name, width: viewport.name, message: `axe ${axe.ids.join(",")}` });
    report.push({ name, width: viewport.name, cls, axe, console: consoleErrors.length });
  }

  await check("home", "/");
  for (const tier of TIERS) await check(`card-${tier}`, `/card?tier=${tier}`);
  if (viewport.name === "390") await check("wallet", "/wallet");
  await context.close();
}

await browser.close();
writeFileSync(`${OUT}card-report.json`, JSON.stringify({ failures, report }, null, 2));
if (failures.length) {
  console.error(JSON.stringify(failures, null, 2));
  process.exit(1);
}
console.log(`ui-card ok: ${report.length} shots`);
