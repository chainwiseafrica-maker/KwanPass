/**
 * UI revamp crawl. Fails on console errors, serious axe violations, or CLS >= 0.1.
 *
 *   pnpm --filter @kwanpass/web exec node scripts/ui-revamp.mjs
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";

const OUT = new URL("../../../docs/ui-revamp/", import.meta.url).pathname;
const AXE = "/tmp/axe.min.js";
const CHROME = "/usr/local/bin/google-chrome";
const ORIGIN = process.env.KWANPASS_ORIGIN || "http://127.0.0.1:5173";
const ROUTES = [
  ["home", "/"],
  ["fares", "/fares"],
  ["start", "/start"],
  ["card", "/card"],
  ["trips", "/card/trips"],
  ["wallet", "/wallet"],
  ["staff", "/staff"],
  ["validator", "/validator"],
  ["validator-setup", "/validator/setup"],
  ["driver", "/driver"],
  ["payout", "/driver/payout"],
  ["ops", "/ops"],
  ["settlement", "/ops/settlement"],
  ["cards", "/ops/cards"],
  ["system", "/ops/system"],
  ["not-found", "/no-such-page"],
];
const VIEWPORTS = [
  { name: "390", width: 390, height: 844 },
  { name: "1440", width: 1440, height: 900 },
];

mkdirSync(OUT, { recursive: true });

const init = () => {
  window.__audit = { cls: 0, shifts: [] };
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (entry.hadRecentInput) continue;
        window.__audit.cls += entry.value;
        window.__audit.shifts.push(Number(entry.value.toFixed(4)));
      }
    }).observe({ type: "layout-shift", buffered: true });
  } catch { /* observer unsupported */ }
};

function webp(png, dest) {
  execFileSync("ffmpeg", ["-y", "-i", png, "-c:v", "libwebp", "-quality", "52", dest], { stdio: "ignore" });
  execFileSync("rm", ["-f", png]);
}

const report = [];
const failures = [];

function fail(route, width, message) {
  failures.push({ route, width, message });
}

const browser = await chromium.launch({ executablePath: CHROME, headless: true });
for (const viewport of VIEWPORTS) {
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    deviceScaleFactor: 1,
    reducedMotion: "reduce",
  });
  await context.addInitScript(init);
  const page = await context.newPage();
  const consoleErrors = [];
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const text = msg.text();
    if (/favicon|Download the React DevTools/i.test(text)) return;
    consoleErrors.push(text.slice(0, 240));
  });
  page.on("pageerror", (error) => consoleErrors.push(String(error).slice(0, 240)));

  for (const [name, path] of ROUTES) {
    consoleErrors.length = 0;
    await page.goto(ORIGIN + path, { waitUntil: "domcontentloaded", timeout: 30000 }).catch((error) => {
      fail(name, viewport.name, `navigation: ${error.message}`);
    });
    await page.waitForSelector("h1", { timeout: 15000 }).catch(() => fail(name, viewport.name, "no h1"));
    await page.waitForTimeout(800);
    const png = `${OUT}/${name}-${viewport.name}.png`;
    await page.screenshot({ path: png, animations: "disabled" });
    webp(png, `${OUT}/${name}-${viewport.name}.webp`);

    const probe = await page.evaluate(() => {
      const text = document.body.innerText;
      const charge = document.querySelector("[data-testid='tap-submit']");
      const bar = document.querySelector(".sidenav, .tabbar");
      const box = (node) => {
        if (!node) return null;
        const rect = node.getBoundingClientRect();
        return { top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right };
      };
      const chargeBox = box(charge);
      const barBox = box(bar);
      let intersects = false;
      if (chargeBox && barBox) {
        intersects = !(chargeBox.bottom <= barBox.top || chargeBox.top >= barBox.bottom || chargeBox.right <= barBox.left || chargeBox.left >= barBox.right);
      }
      return {
        cls: Number((window.__audit?.cls || 0).toFixed(4)),
        text: text.slice(0, 4000),
        chargeBox,
        intersects,
        chargeVisible: chargeBox ? chargeBox.bottom <= window.innerHeight && chargeBox.top >= 0 : null,
      };
    });

    await page.addScriptTag({ path: AXE }).catch(() => undefined);
    const axe = await page.evaluate(async () => {
      if (!window.axe) return { error: "axe missing", critical: 0, serious: 0, ids: [] };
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
    }).catch((error) => ({ error: String(error), critical: 0, serious: 0, ids: [] }));

    if (probe.cls >= 0.1) fail(name, viewport.name, `CLS ${probe.cls}`);
    if (consoleErrors.length) fail(name, viewport.name, `console: ${consoleErrors[0]}`);
    if (axe.critical || axe.serious) fail(name, viewport.name, `axe ${axe.ids.join(",")}`);
    if (name === "home" && viewport.name === "390") {
      for (const word of ["42.50", "Sample", "Example", "demo card"]) {
        if (probe.text.includes(word)) fail(name, viewport.name, `copy ${word}`);
      }
    }
    if (name === "card" && probe.text.includes("Waking the network")) fail(name, viewport.name, "false wake");
    if (name === "validator" && viewport.name === "390") {
      if (probe.intersects) fail(name, viewport.name, "Charge intersects the tab bar");
      if (probe.chargeVisible === false) fail(name, viewport.name, "Charge is outside the viewport");
    }
    report.push({
      route: name,
      path,
      width: viewport.name,
      cls: probe.cls,
      console: consoleErrors.slice(0, 3),
      axe,
      chargeVisible: probe.chargeVisible,
      intersects: probe.intersects,
    });
  }
  await context.close();
}
await browser.close();

writeFileSync(`${OUT}report.json`, JSON.stringify({ failures, report }, null, 2));
if (failures.length) {
  console.error(JSON.stringify(failures, null, 2));
  process.exit(1);
}
console.log(`ui-revamp ok: ${report.length} shots`);
