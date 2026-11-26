import { Account, Keypair, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { startSep24Deposit } from "./sep24.js";

const client = Keypair.random();
const serverKey = Keypair.random();

function challenge(): string {
  const account = new Account(serverKey.publicKey(), "0");
  const tx = new TransactionBuilder(account, { fee: "100", networkPassphrase: Networks.TESTNET })
    .addOperation(Operation.manageData({ name: "kwanpass auth", value: "test" }))
    .setTimeout(300)
    .build();
  tx.sign(serverKey);
  return tx.toXDR();
}

describe("SEP-24", () => {
  it("stops when the anchor does not list the asset", async () => {
    const result = await startSep24Deposit({
      transferServer: "https://anchor.example/sep24",
      secret: client.secret(),
      assetCode: "KGHS",
      amount: "20.00",
      networkPassphrase: Networks.TESTNET,
      fetchImpl: async () =>
        new Response(JSON.stringify({ deposit: { SRT: { enabled: true } } }), { status: 200 }),
    });
    expect(result).toEqual({ error: "The anchor does not take KGHS deposits." });
  });

  it("returns the interactive URL after a signed challenge", async () => {
    const xdr = challenge();
    const seen: string[] = [];
    const result = await startSep24Deposit({
      transferServer: "https://anchor.example/sep24",
      secret: client.secret(),
      assetCode: "KGHS",
      assetIssuer: "GISSUER",
      amount: "20.00",
      networkPassphrase: Networks.TESTNET,
      fetchImpl: async (url, init) => {
        const href = String(url);
        seen.push(`${init?.method ?? "GET"} ${href}`);
        if (href.endsWith("/info")) {
          return new Response(JSON.stringify({ deposit: { KGHS: { enabled: true } } }), { status: 200 });
        }
        if (href.startsWith("https://anchor.example/auth?")) {
          return new Response(JSON.stringify({ transaction: xdr }), { status: 200 });
        }
        if (href === "https://anchor.example/auth") {
          const body = JSON.parse(String(init?.body)) as { transaction?: string };
          expect(body.transaction && body.transaction !== xdr).toBe(true);
          return new Response(JSON.stringify({ token: "jwt-test" }), { status: 200 });
        }
        expect(init?.headers).toMatchObject({ authorization: "Bearer jwt-test" });
        return new Response(
          JSON.stringify({ type: "interactive_customer_info_needed", url: "https://anchor.example/interactive/9" }),
          { status: 200 },
        );
      },
    });
    expect(result).toEqual({ url: "https://anchor.example/interactive/9" });
    expect(seen.some((line) => line.includes("/transactions/deposit/interactive"))).toBe(true);
  });
});
