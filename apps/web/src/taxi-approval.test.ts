import { describe, expect, it, vi } from "vitest";
import { scValToNative } from "@stellar/stellar-sdk";
import type { KwanpassClients } from "@kwanpass/clients";
import { parseTaxiRequest, taxiRequestUrl, authorizeTaxi } from "./taxi-approval";
const mocks = vi.hoisted(() => ({ build: vi.fn(), submit: vi.fn() }));
vi.mock("@stellar/stellar-sdk/contract", async (original) => ({ ...await original<typeof import("@stellar/stellar-sdk/contract")>(), AssembledTransaction: { build: mocks.build } }));
vi.mock("./passkey", () => ({ passkeySubmit: mocks.submit }));
const driver = "GD2NU6QJXVPPODWKZBEWLNM4AFAD7DDKSXEOUYWCJVXLZLY4FQBVYSAX";
const holder = "CAIADCSLFLYFSWVDAXM2AYQKXUB4IVMM36KLMH3ZIKBP2ESATPBCAZMR";
const request = { driver, card: "42", metres: 3200, waitSecs: 120 };
it("round trips a request and rejects malformed or over-ceiling inputs", () => {
 const url = taxiRequestUrl("https://example.test", request);
 expect(parseTaxiRequest(new URL(url).searchParams)).toEqual(request);
 for (const patch of [{driver:"bad"},{card:"-1"},{metres:"200001"},{metres:"1.5"},{wait:"7201"},{wait:"NaN"}]) {
  const params=new URL(url).searchParams;
  for(const [key,value] of Object.entries(patch)) params.set(key,value!);
  expect(() => parseTaxiRequest(params)).toThrow();
 }
});
describe("rider authorization", () => {
 function clients(owner: string) { return { config:{contracts:{taxiTariff:holder},rpcUrl:"https://rpc.test",networkPassphrase:"Test",gateway:{simSource:driver}},fare:{owner_of:vi.fn().mockResolvedValue({result:owner})}} as unknown as KwanpassClients; }
 it("refuses a wallet that does not own the requested card before signing", async () => {
  mocks.build.mockClear(); mocks.submit.mockClear();
  await expect(authorizeTaxi(clients(driver),holder,request)).rejects.toThrow(/own/);
  expect(mocks.build).not.toHaveBeenCalled(); expect(mocks.submit).not.toHaveBeenCalled();
 });
 it("signs authorize_tap for the owner, card and requested separate driver", async () => {
  mocks.build.mockResolvedValue({}); mocks.submit.mockResolvedValue("hash");
  await expect(authorizeTaxi(clients(holder),holder,request)).resolves.toBe("hash");
  const opts=mocks.build.mock.calls.at(-1)![0];
  expect(opts.method).toBe("authorize_tap");
  expect(opts.args.map(scValToNative)).toEqual([holder,42n,driver]);
 });
});
