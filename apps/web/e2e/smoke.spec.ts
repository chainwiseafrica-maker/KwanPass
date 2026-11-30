import { expect, test, type Page } from "@playwright/test";

async function mockChainAndGateway(page: Page) {
  await page.route(/soroban-testnet\.stellar\.org/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, result: {} }),
    }),
  );
  await page.route(/horizon-testnet\.stellar\.org/, (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "{}" }),
  );
  await page.route(/kwanpass-gateway-qns7\.onrender\.com/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true, status: "ok" }),
    }),
  );
}

function attachConsoleGuards(page: Page) {
  const failures: string[] = [];
  page.on("console", (msg) => {
    const text = msg.text();
    if (msg.type() === "error") failures.push(`console.error: ${text}`);
    if (msg.type() === "warning" && /Hydration/i.test(text)) {
      failures.push(`console.warning: ${text}`);
    }
  });
  page.on("pageerror", (err) => {
    failures.push(`pageerror: ${err.message}`);
  });
  return () => {
    expect(failures, failures.join("\n")).toEqual([]);
  };
}

test.describe("PWA smoke without Testnet", () => {
  test("home and start load without console errors", async ({ page }) => {
    await mockChainAndGateway(page);
    const assertClean = attachConsoleGuards(page);

    await page.goto("/");
    await expect(page.getByRole("link", { name: /Get your card|Open my card/i }).first()).toBeVisible();

    await page.goto("/start");
    await expect(page.locator("main#content")).toBeVisible();

    assertClean();
  });
});
