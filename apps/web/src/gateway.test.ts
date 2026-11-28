import { afterEach, describe, expect, it, vi } from "vitest";
import type { KwanpassClients } from "@kwanpass/clients";
import { enrolValidator, validatorStatus } from "./gateway";

const clients = { config: { gateway: { url: "https://gw.example/" } } } as unknown as KwanpassClients;

afterEach(() => vi.restoreAllMocks());

describe("validator enrolment client", () => {
  it("reads the device status from the gateway", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ address: "G1", registered: false, active: false, operator: null, accountExists: false, enrolmentOpen: true, ready: false }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const status = await validatorStatus(clients, "G1");
    expect(status).toMatchObject({ ready: false, enrolmentOpen: true });
    expect(fetchMock).toHaveBeenCalledWith("https://gw.example/api/validators/status?address=G1", expect.anything());
  });
  it("posts the enrolment and surfaces the gateway's message on refusal", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ success: true, data: { address: "G1", registered: true, accountCreated: true } }), { status: 200 })));
    expect(await enrolValidator(clients, "G1")).toMatchObject({ registered: true, accountCreated: true });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ success: false, message: "Too many attempts from this network. Try again in an hour." }), { status: 429 })));
    await expect(enrolValidator(clients, "G1")).rejects.toThrow(/Too many attempts/);
  });
});
