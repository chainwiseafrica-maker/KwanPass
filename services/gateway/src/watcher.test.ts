import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PoolWatcher, type WatcherDeps } from "./watcher.js";

const pool = "GPOOL";
const issuer = "GISSUER";

function payment(token: string) {
  return {
    id: `op-${token}`,
    paging_token: token,
    type: "payment",
    to: pool,
    from: "GFROM",
    asset_code: "KGHS",
    asset_issuer: issuer,
    amount: "10.00",
    transaction_hash: "payhash",
    transaction_successful: true,
    transaction: { memo_type: "id", memo: "1001" },
  };
}

function harness(opts: {
  getTransaction: WatcherDeps["getTransaction"];
  credit?: WatcherDeps["credit"];
  confirm?: WatcherDeps["confirm"];
}) {
  const statePath = path.join(mkdtempSync(path.join(tmpdir(), "kw-watch-")), "pool-watcher.json");
  const credits: string[] = [];
  const fetchImpl = async (url: string) => {
    const body = url.includes("order=desc")
      ? { _embedded: { records: [{ paging_token: "10" }] } }
      : { _embedded: { records: [payment("11")] } };
    return new Response(JSON.stringify(body), { status: 200 });
  };
  const deps: WatcherDeps = {
    horizonUrl: "https://horizon.test",
    pool,
    assetCode: "KGHS",
    assetIssuer: issuer,
    statePath,
    credit: opts.credit ?? (async () => {
      credits.push("topup-hash");
      return { hash: "topup-hash", credited: true };
    }),
    getTransaction: opts.getTransaction,
    confirm: opts.confirm ?? { timeoutMs: 5_000, pollMs: 1, now: () => 0, sleep: async () => undefined },
    log: () => undefined,
    fetchImpl: fetchImpl as typeof fetch,
  };
  const watcher = new PoolWatcher(deps);
  return {
    watcher,
    restart: () => new PoolWatcher(deps),
    credits,
    cursor: () => (JSON.parse(readFileSync(statePath, "utf8")) as { cursor: string }).cursor,
  };
}

describe("pool watcher confirmation", () => {
  it("advances the cursor only after getTransaction returns SUCCESS", async () => {
    const seen: string[] = [];
    const h = harness({
      getTransaction: async (hash) => {
        seen.push(hash);
        return { status: "SUCCESS" };
      },
    });
    expect(await h.watcher.tick()).toBe(1);
    expect(seen).toEqual(["topup-hash"]);
    expect(h.cursor()).toBe("11");
    expect(h.credits).toEqual(["topup-hash"]);
  });

  it("does not advance the cursor when the submit fails", async () => {
    const h = harness({
      getTransaction: async () => ({ status: "SUCCESS" }),
      credit: async () => {
        throw new Error("relay rejected the submit");
      },
    });
    await expect(h.watcher.tick()).rejects.toThrow(/relay rejected/);
    expect(h.cursor()).toBe("10");
  });

  it("does not advance the cursor when getTransaction returns FAILED", async () => {
    const h = harness({ getTransaction: async () => ({ status: "FAILED" }) });
    await expect(h.watcher.tick()).rejects.toThrow(/failed on the ledger/);
    expect(h.cursor()).toBe("10");
    expect(h.watcher.processed).toEqual([]);
  });

  it("does not advance the cursor when confirmation times out", async () => {
    let now = 0;
    const h = harness({
      getTransaction: async () => ({ status: "NOT_FOUND" }),
      confirm: {
        timeoutMs: 1_000,
        pollMs: 400,
        now: () => now,
        sleep: async (ms) => {
          now += ms;
        },
      },
    });
    await expect(h.watcher.tick()).rejects.toThrow(/not confirmed/);
    expect(h.cursor()).toBe("10");
  });
});

describe("durable credit receipts", () => {
  it("records the exact payment and credit only after chain confirmation", async () => {
    const h = harness({getTransaction:async()=>({status:"SUCCESS"})});
    expect(h.watcher.receiptForPayment("payhash")).toBeNull();
    await h.watcher.tick();
    expect(h.watcher.receiptForPayment("payhash")).toEqual({card:"1001",amount:"100000000",paymentHash:"payhash",hash:"topup-hash"});
    expect(h.restart().receiptForPayment("payhash")).toEqual(h.watcher.receiptForPayment("payhash"));
  });
  it("does not expose a failed credit as paid", async () => {
    const h = harness({getTransaction:async()=>({status:"FAILED"})});
    await expect(h.watcher.tick()).rejects.toThrow();
    expect(h.watcher.receiptForPayment("payhash")).toBeNull();
  });
});
