import { createServer, type Server } from "node:http";
import { describe, expect, it } from "vitest";
import { Asset, Keypair, Networks, Transaction, TransactionBuilder } from "@stellar/stellar-sdk";
import { cashOutReady, horizonTreasury, mintForDeposit, withdrawToMomo, WITHDRAW_OFF, WITHDRAW_ON, type Treasury } from "./cash.js";
import { Paystack } from "./paystack.js";
import { DepositStore } from "./store.js";

function memoryTreasury(start = 0n): Treasury & { log: string[] } {
  let supply = start;
  const log: string[] = [];
  return {
    log,
    async supply() {
      return supply;
    },
    async mint(stroops) {
      supply += stroops;
      log.push(`mint ${stroops}`);
      return "mint-hash";
    },
    async burn(stroops) {
      supply -= stroops;
      log.push(`burn ${stroops}`);
      return "burn-hash";
    },
  };
}

function paystack(calls: string[]) {
  const fetchImpl: typeof fetch = async (url, init) => {
    calls.push(`${init?.method ?? "GET"} ${url}`);
    const path = String(url);
    if (path.endsWith("/transferrecipient")) {
      return new Response(JSON.stringify({ status: true, message: "ok", data: { recipient_code: "RCP_test" } }), { status: 200 });
    }
    if (path.endsWith("/transfer")) {
      return new Response(JSON.stringify({ status: true, message: "ok", data: { transfer_code: "TRF_test", reference: "r", status: "success" } }), { status: 200 });
    }
    return new Response(JSON.stringify({ status: false, message: "unexpected", data: null }), { status: 404 });
  };
  return new Paystack("sk_test_example", fetchImpl);
}

function account(id: string, balances: object[]) {
  return { id, account_id: id, sequence: "100", balances, signers: [], data_attr: {} };
}

/** Issuer accounts omit their own asset. Outstanding supply is the /assets record. */
async function horizonFixture(issuer: string, distribution: string, opts: { apply: boolean } = { apply: true }): Promise<{ url: string; close: () => Promise<void>; state: { posts: number } }> {
  const state = { posts: 0, distribution: "100.0000000", txs: [] as { hash: string; memo: string }[] };
  const server: Server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const send = (body: unknown) => {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    };
    if (req.method === "GET" && url.pathname === `/accounts/${issuer}`) {
      return send(account(issuer, [{ asset_type: "native", balance: "10000.0000000" }]));
    }
    if (req.method === "GET" && url.pathname === `/accounts/${distribution}`) {
      return send(account(distribution, [
        { asset_type: "native", balance: "100.0000000" },
        { asset_type: "credit_alphanum4", asset_code: "KGHS", asset_issuer: issuer, balance: state.distribution },
      ]));
    }
    if (req.method === "GET" && url.pathname === `/accounts/${distribution}/transactions`) {
      return send({ _embedded: { records: state.txs.map((tx) => ({ id: tx.hash, hash: tx.hash, successful: true, memo_type: "hash", memo: tx.memo })) } });
    }
    if (req.method === "GET" && url.pathname === "/assets") {
      return send({
        _embedded: {
          records: [{
            asset_code: "KGHS",
            asset_issuer: issuer,
            balances: { authorized: "10.0000000", authorized_to_maintain_liabilities: "1.5000000", unauthorized: "0.5000000" },
            claimable_balances_amount: "2.0000000",
            liquidity_pools_amount: "0.2500000",
            contracts_amount: "3.7500000",
          }],
        },
      });
    }
    if (req.method === "POST" && url.pathname === "/transactions") {
      const chunks: Buffer[] = [];
      req.on("data", (chunk) => chunks.push(chunk as Buffer));
      req.on("end", () => {
        const xdr = decodeURIComponent(Buffer.concat(chunks).toString("utf8").replace(/^tx=/, ""));
        const tx = TransactionBuilder.fromXDR(xdr, Networks.TESTNET);
        if (!(tx instanceof Transaction)) throw new Error("expected a transaction");
        const memo = Buffer.from(tx.memo.value as Uint8Array).toString("hex");
        state.posts += 1;
        if (opts.apply) state.distribution = "90.0000000";
        const hash = "burn-1";
        state.txs.push({ hash, memo });
        send({ hash, successful: true });
      });
      return;
    }
    res.writeHead(404, { "content-type": "application/json" });
    res.end(JSON.stringify({ type: "not_found", status: 404 }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as { port: number }).port;
  return { url: `http://127.0.0.1:${port}`, close: () => new Promise((resolve) => server.close(() => resolve())), state };
}

function treasuryOn(url: string, issuer: Keypair, distribution: Keypair) {
  return horizonTreasury({
    horizonUrl: url,
    networkPassphrase: Networks.TESTNET,
    issuerSecret: issuer.secret(),
    distributionSecret: distribution.secret(),
    asset: new Asset("KGHS", issuer.publicKey()),
  });
}

describe("Horizon KGHS supply", () => {
  it("reads outstanding supply from the assets record when the issuer account has no KGHS line", async () => {
    const issuer = Keypair.random();
    const distribution = Keypair.random();
    const horizon = await horizonFixture(issuer.publicKey(), distribution.publicKey());
    try {
      const treasury = treasuryOn(horizon.url, issuer, distribution);
      // 10 + 1.5 + 0.5 + 2 + 0.25 + 3.75 = 18 GHS.
      await expect(treasury.supply()).resolves.toBe(180_000_000n);
    } finally {
      await horizon.close();
    }
  });

  it("records a burn that landed and does not burn again when the balance check failed", async () => {
    const issuer = Keypair.random();
    const distribution = Keypair.random();
    const horizon = await horizonFixture(issuer.publicKey(), distribution.publicKey(), { apply: false });
    try {
      const treasury = treasuryOn(horizon.url, issuer, distribution);
      await expect(treasury.burn(100_000_000n, "wd-retry")).rejects.toThrow(/landed/);
      expect(horizon.state.posts).toBe(1);
      await expect(treasury.burn(100_000_000n, "wd-retry")).resolves.toBe("burn-1");
      expect(horizon.state.posts).toBe(1);
      const restarted = treasuryOn(horizon.url, issuer, distribution);
      await expect(restarted.burn(100_000_000n, "wd-retry")).resolves.toBe("burn-1");
      expect(horizon.state.posts).toBe(1);
      const calls: string[] = [];
      const paid = await withdrawToMomo(
        { treasury, paystack: paystack(calls) },
        { amountGhs: "10.00", phone: "0551234987", provider: "MTN", reference: "wd-retry" },
      );
      expect(paid.burnHash).toBe("burn-1");
      expect(paid.transferCode).toBe("TRF_test");
      expect(horizon.state.posts).toBe(1);
      expect(calls).toHaveLength(2);
      const store = new DepositStore(":memory:");
      store.rememberChainPayment("wd-retry", "burn-1");
      expect(store.chainPayment("wd-retry")).toBe("burn-1");
      store.rememberChainPayment("wd-retry", "other");
      expect(store.chainPayment("wd-retry")).toBe("burn-1");
    } finally {
      await horizon.close();
    }
  });
});

describe("withdraw advertisement", () => {
  it("stays off unless a Paystack test key and the issuer seed are both set", () => {
    expect(cashOutReady({})).toBe(false);
    expect(cashOutReady({ PAYSTACK_SECRET_KEY: "sk_test_x" })).toBe(false);
    expect(cashOutReady({ PAYSTACK_SECRET_KEY: "sk_live_x", ISSUER_SECRET: Keypair.random().secret() })).toBe(false);
    expect(cashOutReady({ PAYSTACK_SECRET_KEY: "sk_test_x", ISSUER_SECRET: Keypair.random().secret() })).toBe(true);
    expect(WITHDRAW_OFF).toMatch(/stays off/);
    expect(WITHDRAW_ON).toMatch(/test mode/);
  });
});

describe("KGHS supply and Paystack test transfer", () => {
  it("mints a deposit into supply and burns the same amount on withdraw", async () => {
    const treasury = memoryTreasury(1_000_000_000n);
    const minted = await mintForDeposit(treasury, "10.00", "dep-1");
    expect(minted.supply).toBe(1_000_000_000n + 100_000_000n);
    const calls: string[] = [];
    const paid = await withdrawToMomo(
      { treasury, paystack: paystack(calls) },
      { amountGhs: "10.00", phone: "0551234987", provider: "MTN", reference: "wd-1" },
    );
    expect(paid.burnHash).toBe("burn-hash");
    expect(paid.transferCode).toBe("TRF_test");
    expect(paid.supply).toBe(1_000_000_000n);
    expect(calls.map((call) => call.split(" ").slice(1).join(" "))).toEqual([
      "https://api.paystack.co/transferrecipient",
      "https://api.paystack.co/transfer",
    ]);
  });

  it("does not call Paystack when the burn does not land", async () => {
    const treasury = memoryTreasury(50_000_000n);
    treasury.burn = async () => {
      throw new Error("Payment missing for wd-2 landed but the distribution balance went 1 -> 1.");
    };
    const calls: string[] = [];
    await expect(
      withdrawToMomo({ treasury, paystack: paystack(calls) }, { amountGhs: "10.00", phone: "0551234987", provider: "MTN", reference: "wd-2" }),
    ).rejects.toThrow(/distribution balance/);
    expect(calls).toEqual([]);
  });

  it("refuses a live Paystack key", async () => {
    const fetchImpl: typeof fetch = async () => {
      throw new Error("should not be called");
    };
    const live = new Paystack("sk_live_secret", fetchImpl);
    await expect(live.createMomoRecipient({ name: "A", phone: "0551234987", provider: "MTN" })).rejects.toThrow(/test mode only/);
  });
});
