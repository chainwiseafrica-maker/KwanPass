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

  it("labels health as Testnet", async () => {
    delete process.env.DEMO_MODE;
    const result = await handleDemoApi("GET", "/api/health", "");
    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({ ok: true, network: "testnet", demo: false });
  });
});
