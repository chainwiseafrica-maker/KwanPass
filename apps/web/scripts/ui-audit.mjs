/**
 * Throwaway UI audit crawl. Does not change product behaviour.
 * Writes docs/ui-audit/report.json and compressed WebP screenshots.
 *
 *   pnpm --filter @kwanpass/web exec node scripts/ui-audit.mjs
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";

const OUT = "/agent/repos/KwanPass/docs/ui-audit";
const AXE = "/tmp/axe.min.js";
const CHROME = "/usr/local/bin/google-chrome";
const ORIGINS = [
  ["live", "https://kwanpass-web-stellar-qns7.onrender.com"],
  ["local", "http://127.0.0.1:5173"],
];
const ROUTES = [
  ["home", "/"],
  ["start", "/start"],
  ["wallet", "/wallet"],
  ["commuter", "/commuter"],
  ["validator", "/validator"],
  ["driver", "/driver"],
  ["ops", "/ops"],
  ["not-found", "/no-such-page"],
];
const VIEWPORTS = [
  { name: "390", width: 390, height: 844 },
  { name: "768", width: 768, height: 1024 },
  { name: "1440", width: 1440, height: 900 },
];

mkdirSync(OUT, { recursive: true });

const init = () => {
  window.__audit = { cls: 0, lcp: 0, inp: 0, shifts: [] };
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (entry.hadRecentInput) continue;
        window.__audit.cls += entry.value;
        const sources = (entry.sources || []).slice(0, 3).map((source) => {
          const node = source.node;
          if (!node) return "";
          return node.className && String(node.className).slice(0, 80) || node.nodeName;
        });
        window.__audit.shifts.push({ value: Number(entry.value.toFixed(4)), sources });
      }
    }).observe({ type: "layout-shift", buffered: true });
  } catch { /* observer unsupported */ }
  try {
    new PerformanceObserver((list) => {
      const entries = list.getEntries();
      const last = entries[entries.length - 1];
      if (last) window.__audit.lcp = last.startTime;
    }).observe({ type: "largest-contentful-paint", buffered: true });
  } catch { /* observer unsupported */ }
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (entry.duration > window.__audit.inp) window.__audit.inp = entry.duration;
      }
    }).observe({ type: "event", buffered: true, durationThreshold: 16 });
  } catch { /* observer unsupported */ }
};

function webp(pngPath, webpPath) {
  execFileSync("ffmpeg", ["-y", "-i", pngPath, "-c:v", "libwebp", "-quality", "48", webpPath], { stdio: "ignore" });
}

async function shot(page, file) {
  const png = `${OUT}/${file}.png`;
  const webpPath = `${OUT}/${file}.webp`;
  await page.screenshot({ path: png, fullPage: true, animations: "disabled", timeout: 30000 });
  webp(png, webpPath);
  execFileSync("rm", ["-f", png]);
  return `${file}.webp`;
}

async function settle(page) {
  await page.waitForSelector("h1, h2", { timeout: 20000 }).catch(() => undefined);
  await page.waitForTimeout(1200);
}

async function metrics(page) {
  return page.evaluate(() => {
    const audit = window.__audit || { cls: 0, lcp: 0, inp: 0, shifts: [] };
    const overflow = document.documentElement.scrollWidth - document.documentElement.clientWidth;
    const sidenav = document.querySelector(".sidenav");
    const brand = document.querySelector(".brand-name strong");
    const flag = document.querySelector(".mobile-bar .testnet-flag, .sidenav .testnet-flag");
    const box = (node) => {
      if (!node) return null;
      const rect = node.getBoundingClientRect();
      return {
        text: (node.textContent || "").trim().slice(0, 80),
        clipped: node.scrollWidth > node.clientWidth + 1,
        offscreen: rect.right > window.innerWidth + 1 || rect.left < -1,
        w: Math.round(rect.width),
        h: Math.round(rect.height),
      };
    };
    const small = [];
    for (const node of document.querySelectorAll("a, button, input, summary, [role='button']")) {
      const rect = node.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) continue;
      if (rect.width < 44 || rect.height < 44) {
        const style = getComputedStyle(node);
        if (style.visibility === "hidden" || style.display === "none") continue;
        small.push({
          name: (node.getAttribute("aria-label") || node.textContent || node.tagName).trim().replace(/\s+/g, " ").slice(0, 60),
          w: Math.round(rect.width),
          h: Math.round(rect.height),
        });
      }
    }
    const headings = [...document.querySelectorAll("h1, h2, h3, summary")].map((node) => ({
      tag: node.tagName,
      text: (node.textContent || "").trim().replace(/\s+/g, " ").slice(0, 90),
    }));
    const nav = [...document.querySelectorAll(".site-nav a, .tabbar a, footer nav a")].map((node) => ({
      text: (node.textContent || "").trim(),
      href: node.getAttribute("href"),
    }));
    const sections = [...document.querySelectorAll("main section[id], main section")].slice(0, 24).map((node) => ({
      id: node.id || "",
      heading: (node.querySelector("h2, h3")?.textContent || "").trim().slice(0, 80),
    }));
    return {
      cls: Number(audit.cls.toFixed(4)),
      lcpMs: Math.round(audit.lcp || 0),
      inpMs: Math.round(audit.inp || 0),
      shifts: audit.shifts.slice(0, 8),
      overflow,
      sidenavPosition: sidenav ? getComputedStyle(sidenav).position : null,
      brand: box(brand),
      flag: box(flag),
      smallTargets: small.slice(0, 25),
      smallTargetCount: small.length,
      headings,
      nav,
      sections,
      title: document.title,
      h1: (document.querySelector("h1")?.textContent || "").trim(),
    };
  });
}

async function runAxe(page) {
  await page.addScriptTag({ path: AXE }).catch(() => undefined);
  return page.evaluate(async () => {
    if (!window.axe) return { error: "axe did not load", counts: {}, violations: [] };
    const result = await window.axe.run(document, { resultTypes: ["violations"] });
    const counts = { critical: 0, serious: 0, moderate: 0, minor: 0 };
    const violations = result.violations.map((item) => {
      counts[item.impact] = (counts[item.impact] || 0) + item.nodes.length;
      return {
        id: item.id,
        impact: item.impact,
        help: item.help,
        nodes: item.nodes.length,
        sample: item.nodes.slice(0, 2).map((node) => String(node.target).slice(0, 140)),
      };
    });
    return { counts, violations };
  }).catch((error) => ({ error: String(error), counts: {}, violations: [] }));
}

async function crawl(browser, label, origin) {
  const rows = [];
  for (const viewport of VIEWPORTS) {
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      deviceScaleFactor: 1,
      reducedMotion: "no-preference",
    });
    await context.addInitScript(init);
    const page = await context.newPage();
    const consoleEvents = [];
    const failed = [];
    page.on("console", (msg) => {
      if (msg.type() === "error" || msg.type() === "warning") {
        consoleEvents.push({ type: msg.type(), text: msg.text().slice(0, 300) });
      }
    });
    page.on("pageerror", (error) => consoleEvents.push({ type: "pageerror", text: String(error).slice(0, 300) }));
    page.on("requestfailed", (request) => {
      failed.push({ url: request.url().slice(0, 180), error: request.failure()?.errorText || "failed" });
    });
    page.on("response", (response) => {
      if (response.status() >= 400) failed.push({ url: response.url().slice(0, 180), status: response.status() });
    });

    for (const [name, path] of ROUTES) {
      const started = consoleEvents.length;
      const failedAt = failed.length;
      const url = origin + path;
      let navError = null;
      try {
        await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
        await settle(page);
        if (name === "ops") {
          await page.getByText(/Updated|could not|Waking the network|No trips yet today|worked example/i).first().waitFor({ timeout: 20000 }).catch(() => undefined);
        }
      } catch (error) {
        navError = String(error).slice(0, 240);
      }
      let file = null;
      try {
        file = await shot(page, `${label}-${viewport.name}-${name}`);
      } catch (error) {
        navError = `${navError || ""} shot:${String(error).slice(0, 160)}`;
      }
      const measured = await metrics(page).catch((error) => ({ error: String(error) }));
      let axe = null;
      if (viewport.name !== "768") axe = await runAxe(page);
      if ((name === "home" || name === "wallet") && viewport.name === "390") {
        const target = name === "home" ? page.locator("summary").first() : page.locator("button").first();
        await target.click({ timeout: 4000 }).catch(() => undefined);
        await page.waitForTimeout(400);
        measured.inpMs = Math.round(await page.evaluate(() => window.__audit?.inp || 0));
        measured.lcpMs = Math.round(await page.evaluate(() => window.__audit?.lcp || 0));
        measured.cls = await page.evaluate(() => Number((window.__audit?.cls || 0).toFixed(4)));
      }
      rows.push({
        origin: label,
        viewport: viewport.name,
        route: name,
        url,
        file,
        navError,
        console: consoleEvents.slice(started),
        failed: failed.slice(failedAt).filter((item) => !String(item.url).includes("favicon")),
        ...measured,
        axe,
      });
      console.log("crawled", label, viewport.name, name, file || navError);
    }

    if (viewport.name === "390" || viewport.name === "1440") {
      try {
        await page.goto(`${origin}/commuter`, { waitUntil: "domcontentloaded", timeout: 60000 });
        await settle(page);
        await page.getByRole("button", { name: "Network status" }).click({ timeout: 8000 });
        await page.getByRole("heading", { name: "Network status" }).waitFor({ timeout: 8000 });
        await page.waitForTimeout(800);
        const file = await shot(page, `${label}-${viewport.name}-network`);
        const measured = await metrics(page);
        const axe = await runAxe(page);
        const hrefs = await page.locator(".contract-list a").evaluateAll((nodes) => nodes.map((node) => ({ text: node.textContent, href: node.getAttribute("href") })));
        rows.push({ origin: label, viewport: viewport.name, route: "network", url: `${origin}/commuter#network`, file, hrefs, ...measured, axe, console: [], failed: [] });
        console.log("crawled", label, viewport.name, "network", file);
      } catch (error) {
        rows.push({ origin: label, viewport: viewport.name, route: "network", navError: String(error).slice(0, 240) });
        console.log("network failed", label, viewport.name, String(error).slice(0, 160));
      }
    }
    await context.close();
  }
  return rows;
}

async function states(browser) {
  const out = [];
  async function record(name, setup) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
    await context.addInitScript(init);
    const page = await context.newPage();
    const notes = [];
    page.on("pageerror", (error) => notes.push(String(error).slice(0, 200)));
    page.on("console", (msg) => { if (msg.type() === "error") notes.push(msg.text().slice(0, 200)); });
    let file = null;
    let text = "";
    try {
      await setup(page, context);
      text = (await page.locator("body").innerText({ timeout: 8000 })).slice(0, 1200);
      file = await shot(page, `local-390-state-${name}`);
    } catch (error) {
      notes.push(String(error).slice(0, 240));
    }
    out.push({ name, file, text, notes });
    console.log("state", name, file || notes[0]);
    await context.close();
  }

  await record("empty-commuter", async (page) => {
    await page.goto("http://127.0.0.1:5173/commuter", { waitUntil: "domcontentloaded" });
    await page.getByText("No card yet").waitFor({ timeout: 15000 });
    await page.getByText("No trips in the last 7 days").waitFor({ timeout: 15000 });
  });

  await record("loading-commuter", async (page, context) => {
    await context.route("**/*soroban-testnet.stellar.org/**", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 8000));
      await route.continue();
    });
    await page.addInitScript(() => localStorage.setItem("kwanpass-demo-card", "1001"));
    await page.goto("http://127.0.0.1:5173/commuter", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(1800);
  });

  await record("error-commuter", async (page, context) => {
    await context.route("**/*soroban-testnet.stellar.org/**", (route) => route.abort("failed"));
    await page.addInitScript(() => localStorage.setItem("kwanpass-demo-card", "1001"));
    await page.goto("http://127.0.0.1:5173/commuter", { waitUntil: "domcontentloaded" });
    await page.getByText(/unavailable|wrong|error|could not/i).first().waitFor({ timeout: 15000 }).catch(() => undefined);
    await page.waitForTimeout(1500);
  });

  await record("offline-validator", async (page) => {
    await page.goto("http://127.0.0.1:5173/validator", { waitUntil: "domcontentloaded" });
    await settle(page);
    await page.getByTestId("more-tools").click();
    await page.getByTestId("offline-toggle").check();
    await page.getByText("Offline").first().waitFor({ timeout: 5000 });
  });

  await record("pending-validator", async (page) => {
    await page.addInitScript(() => {
      localStorage.setItem("kwanpass.wallet.card", "4242");
      localStorage.setItem("kwanpass-demo-card", "4242");
    });
    await page.goto("http://127.0.0.1:5173/validator", { waitUntil: "domcontentloaded" });
    await settle(page);
    await page.getByTestId("more-tools").click();
    await page.getByTestId("offline-toggle").check();
    await page.getByTestId("testnet-demo").check();
    await page.getByTestId("present-browser-card").click();
    await page.getByTestId("tap-submit").click();
    await page.getByText(/Pending|Queued|Outbox/i).first().waitFor({ timeout: 8000 });
  });

  await record("wallet-not-installed", async (page) => {
    await page.goto("http://127.0.0.1:5173/driver", { waitUntil: "domcontentloaded" });
    await settle(page);
    await page.getByTestId("signin-wallet").click({ timeout: 15000 });
    await page.waitForTimeout(2000);
  });

  await record("rejected-passkey", async (page) => {
    await page.goto("http://127.0.0.1:5173/start", { waitUntil: "domcontentloaded" });
    await settle(page);
    const button = page.getByTestId("onboard-create");
    if (await button.isEnabled()) await button.click({ timeout: 8000 });
    await page.waitForTimeout(2500);
  });

  await record("ops-open", async (page) => {
    await page.goto("http://127.0.0.1:5173/ops", { waitUntil: "domcontentloaded" });
    await page.getByText(/Updated|worked example|No trips yet today|Waking the network/i).first().waitFor({ timeout: 25000 }).catch(() => undefined);
    await page.waitForTimeout(1000);
    const folds = page.locator("details.fold summary");
    const count = await folds.count();
    for (let index = 0; index < Math.min(count, 8); index += 1) {
      await folds.nth(index).click().catch(() => undefined);
    }
    await page.waitForTimeout(400);
  });

  await record("demo-driver", async (page) => {
    await page.goto("http://127.0.0.1:5173/driver", { waitUntil: "domcontentloaded" });
    await settle(page);
    await page.getByTestId("testnet-demo").scrollIntoViewIfNeeded();
  });

  await record("preview-wallet", async (page) => {
    await page.goto("http://127.0.0.1:5173/wallet?preview=recovery", { waitUntil: "domcontentloaded" });
    await settle(page);
  });

  return out;
}

const browser = await chromium.launch({
  executablePath: CHROME,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});

const report = { started: new Date().toISOString(), routes: [], states: [] };
try {
  for (const [label, origin] of ORIGINS) {
    report.routes.push(...await crawl(browser, label, origin));
    writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 2));
  }
  report.states = await states(browser);
  report.finished = new Date().toISOString();
  writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 2));
} finally {
  await browser.close();
}
console.log("audit wrote", `${OUT}/report.json`);
