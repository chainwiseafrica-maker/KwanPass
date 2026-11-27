import { afterEach, describe, expect, it } from "vitest";
import { handleDemoApi } from "./demo-api.js";

const previousMode = process.env.DEMO_MODE;
const previousCap = process.env.DEMO_MAX_TOPUP_GHS;

afterEach(() => {
  if (previousMode === undefined) delete process.env.DEMO_MODE;
  else process.env.DEMO_MODE = previousMode;
  if (previousCap === undefined) delete process.env.DEMO_MAX_TOPUP_GHS;
  else process.env.DEMO_MAX_TOPUP_GHS = previousCap;
});

describe("demo signer", () => {
  it("rejects an oversized top-up before calling the payment API", async () => {
    process.env.DEMO_MODE = "1";
    process.env.DEMO_MAX_TOPUP_GHS = "100";
    const result = await handleDemoApi(
      "POST",
      "/api/topup/initiate",
      JSON.stringify({ card: "1001", amount: "250", method: "momo" }),
    );
    expect(result.status).toBe(400);
    expect(JSON.stringify(result.body)).toMatch(/100\.00 KGHS/);
  });

  it("refuses every admin route when no token is configured", async () => {
    const previous = process.env.ADMIN_TOKEN;
    delete process.env.ADMIN_TOKEN;
    const routes = [
      "/api/demo/set-cfg",
      "/api/demo/set-split",
      "/api/demo/set-tariff",
      "/api/demo/block",
      "/api/demo/register-validator",
      "/api/demo/withdraw",
      "/api/demo/withdraw-operator",
      "/api/cashout",
    ];
    const results = await Promise.all(routes.map((route) => handleDemoApi("POST", route, "{}", "anything")));
    if (previous === undefined) delete process.env.ADMIN_TOKEN;
    else process.env.ADMIN_TOKEN = previous;
    expect(results.map((result) => result.status)).toEqual(routes.map(() => 403));
    expect(results.every((result) => JSON.stringify(result.body).includes("disabled"))).toBe(true);
  });

  it("rejects a bad admin token and a card outside the demo range", async () => {
    const previousToken = process.env.ADMIN_TOKEN;
    process.env.ADMIN_TOKEN = "pitch-token";
    const denied = await handleDemoApi("POST", "/api/demo/block", JSON.stringify({ card: "1001", blocked: true }), "wrong");
    const allowedGate = await handleDemoApi("POST", "/api/demo/block", JSON.stringify({ card: "1001", blocked: true }), "pitch-token");
    const foreign = await handleDemoApi("POST", "/api/demo/tap", JSON.stringify({ card: "9404", mode: 1, km: 3 }));
    const batch = await handleDemoApi(
      "POST",
      "/api/demo/tap-batch",
      JSON.stringify({ taps: [{ card: "2000", mode: 1, km: 1, clientSeq: "1" }] }),
    );
    if (previousToken === undefined) delete process.env.ADMIN_TOKEN;
    else process.env.ADMIN_TOKEN = previousToken;
    expect(denied.status).toBe(403);
    expect(allowedGate.status).not.toBe(403);
    expect(foreign.status).toBe(403);
    expect(batch.status).toBe(403);
    process.env.DEMO_MODE = "1";
    const topUp = await handleDemoApi("POST", "/api/topup/initiate", JSON.stringify({ card: "9999", amount: "1", method: "momo" }));
    delete process.env.DEMO_MODE;
    expect(topUp.status).toBe(403);
    expect(JSON.stringify(topUp.body)).toMatch(/public demo range/);
  });

  it("labels health as Testnet", async () => {
    delete process.env.DEMO_MODE;
    const result = await handleDemoApi("GET", "/api/health", "");
    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({ ok: true, network: "testnet", demo: false });
  });
});
