import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { Treasury } from "./cash.js";
import { Paystack } from "./paystack.js";
import { DepositStore } from "./store.js";
import { pollWithdrawals, withdrawMemo, type IncomingPayment, type WithdrawWatchDeps } from "./withdraw.js";

const DIST = "GDIST";
const ISSUER = "GISSUER";
const TX = "8f8097ab-c781-4118-8d71-46ff996acdfd";

function paystack(transfers: string[]) {
  const fetchImpl: typeof fetch = async (url) => {
    const target = String(url);
    if (target.endsWith("/transferrecipient")) {
      return new Response(JSON.stringify({ status: true, message: "ok", data: { recipient_code: "RCP_test" } }), { status: 200 });
    }
    if (target.endsWith("/transfer")) {
      transfers.push("transfer");
      return new Response(JSON.stringify({ status: true, message: "ok", data: { transfer_code: "TRF_test", reference: "r", status: "success" } }), { status: 200 });
    }
    return new Response("no", { status: 404 });
  };
  return new Paystack("sk_test_x", fetchImpl);
}

function world(file?: string) {
  const store = new DepositStore(file ?? ":memory:");
  const burns: string[] = [];
  const rpc: { method: string; params: Record<string, unknown> }[] = [];
  const transfers: string[] = [];
  const treasury: Treasury = {
    async supply() {
      return 0n;
    },
    async mint() {
      return "mint";
    },
    async burn(_stroops, ref) {
      burns.push(ref);
      return "burn-" + ref;
    },
  };
  const memo = withdrawMemo(TX);
  store.saveWithdraw({ transaction_id: TX, phone: "0551234987", provider: "MTN", amount: "10.00", memo, destination: DIST });
  const deps = (payments: WithdrawWatchDeps["payments"]): WithdrawWatchDeps => ({
    store,
    distributionAccount: DIST,
    assetCode: "KGHS",
    assetIssuer: ISSUER,
    payments,
    platform: {
      getTransaction: async () => ({
        id: TX,
        sep: "24",
        kind: "withdrawal",
        status: "pending_user_transfer_start",
        memo,
        memo_type: "id",
        amount_in: { amount: "10.00", asset: `stellar:KGHS:${ISSUER}` },
      }),
      rpc: async (method, params) => {
        rpc.push({ method, params });
        return {} as never;
      },
    },
    treasury,
    paystack: paystack(transfers),
    log: () => undefined,
  });
  return { store, burns, rpc, transfers, memo, deps };
}

function payment(memo: string, patch: Partial<IncomingPayment> = {}): IncomingPayment {
  return {
    paging_token: "100",
    transaction_hash: "stellarhash",
    from: "GSENDER",
    to: DIST,
    amount: "10.0000000",
    asset_code: "KGHS",
    asset_issuer: ISSUER,
    memo,
    memo_type: "id",
    type: "payment",
    ...patch,
  };
}

describe("SEP-24 withdrawal watcher", () => {
  it("burns and transfers once when the same payment is seen twice and after a restart", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "kwanpass-wd-"));
    const file = path.join(dir, "anchor.sqlite");
    const first = world(file);
    const seen = [payment(first.memo)];
    const source = (cursor: string) => Promise.resolve(seen.filter((row) => row.paging_token > cursor));
    await pollWithdrawals(first.deps(source));
    await pollWithdrawals(first.deps(source));
    expect(first.burns).toEqual([TX]);
    expect(first.transfers).toEqual(["transfer"]);
    expect(first.rpc.map((call) => call.method)).toEqual(["notify_onchain_funds_received", "notify_offchain_funds_sent"]);

    const again = world(file);
    again.store.setWithdrawCursor("");
    await pollWithdrawals(again.deps(source));
    expect(again.burns).toEqual([]);
    expect(again.transfers).toEqual([]);
    expect(first.store.withdraw(TX)?.state).toBe("sent");
  });

  it("ignores a different memo and flags a wrong asset or amount once", async () => {
    const ignored = world();
    await pollWithdrawals(ignored.deps(async () => [payment("999")]));
    expect(ignored.burns).toEqual([]);
    expect(ignored.rpc).toEqual([]);
    expect(ignored.store.withdraw(TX)?.state).toBe("awaiting");

    const wrongAsset = world();
    const bad = payment(wrongAsset.memo, { paging_token: "200", asset_code: "XLM", asset_issuer: undefined });
    await pollWithdrawals(wrongAsset.deps(async () => [bad]));
    await pollWithdrawals(wrongAsset.deps(async () => [bad]));
    expect(wrongAsset.burns).toEqual([]);
    expect(wrongAsset.rpc.map((call) => call.method)).toEqual(["notify_transaction_error"]);
    expect(wrongAsset.store.withdraw(TX)?.state).toBe("error");
    expect(wrongAsset.store.withdraw(TX)?.error).toMatch(/XLM/);

    const wrongAmount = world();
    await pollWithdrawals(wrongAmount.deps(async () => [payment(wrongAmount.memo, { paging_token: "300", amount: "9.0000000" })]));
    expect(wrongAmount.burns).toEqual([]);
    expect(wrongAmount.store.withdraw(TX)?.state).toBe("error");
    expect(wrongAmount.store.withdraw(TX)?.error).toMatch(/9\.0000000/);
  });

  it("skips notify_onchain_funds_received when the platform is already pending_anchor", async () => {
    const w = world();
    const hash = "18637db2e8131e85f9dc79741385112b3b19ad5fd321c4786ffbbd3880e5a60b";
    const pay = payment(w.memo, { transaction_hash: hash });
    await pollWithdrawals({
      ...w.deps(async () => [pay]),
      platform: {
        getTransaction: async () => ({
          id: TX,
          sep: "24",
          kind: "withdrawal",
          status: "pending_anchor",
          memo: w.memo,
          memo_type: "id",
          amount_in: { amount: "10.00", asset: `stellar:KGHS:${ISSUER}` },
          stellar_transactions: [{ id: hash }],
        }),
        rpc: async (method, params) => {
          w.rpc.push({ method, params });
          return {};
        },
      },
    });
    expect(w.rpc.map((call) => call.method)).not.toContain("notify_onchain_funds_received");
    expect(w.burns).toEqual([TX]);
    expect(w.transfers).toEqual(["transfer"]);
    expect(w.rpc.map((call) => call.method)).toEqual(["notify_offchain_funds_sent"]);
  });

  it("leaves a retryable platform error unprocessed and succeeds on the next pass", async () => {
    const w = world();
    let notifies = 0;
    const pay = payment(w.memo, { paging_token: "400" });
    const deps = w.deps(async () => [pay]);
    deps.platform = {
      getTransaction: async () => ({ id: TX, sep: "24", kind: "withdrawal", status: "pending_user_transfer_start", memo: w.memo, memo_type: "id" }),
      rpc: async (method, params) => {
        if (method === "notify_onchain_funds_received" && notifies++ === 0) {
          throw new Error("platform rpc notify_onchain_funds_received failed: unavailable");
        }
        w.rpc.push({ method, params });
        return {};
      },
    };
    await pollWithdrawals(deps);
    expect(w.store.withdraw(TX)?.state).toBe("awaiting");
    expect(w.store.hasWithdrawPayment(pay.paging_token)).toBe(false);
    expect(w.burns).toEqual([]);
    expect(w.rpc.map((call) => call.method)).not.toContain("notify_transaction_error");
    await pollWithdrawals(deps);
    expect(w.burns).toEqual([TX]);
    expect(w.transfers).toEqual(["transfer"]);
    expect(w.store.withdraw(TX)?.state).toBe("sent");
  });

  it("recovers an error row into one burn and one transfer, then does nothing", async () => {
    const w = world();
    const hash = "18637db2e8131e85f9dc79741385112b3b19ad5fd321c4786ffbbd3880e5a60b";
    w.store.patchWithdraw(TX, { state: "error", error: "RPC method[notify_onchain_funds_received] is not supported. Status[pending_anchor]", burn_hash: null });
    const deps = w.deps(async () => []);
    deps.platform = {
      getTransaction: async () => ({
        id: TX,
        sep: "24",
        kind: "withdrawal",
        status: "error",
        memo: w.memo,
        memo_type: "id",
        amount_in: { amount: "10.00", asset: `stellar:KGHS:${ISSUER}` },
        stellar_transactions: [{ id: hash }],
      }),
      rpc: async (method, params) => {
        w.rpc.push({ method, params });
        return {};
      },
    };
    await pollWithdrawals(deps);
    expect(w.rpc.map((call) => call.method)).toEqual(["notify_transaction_recovery", "notify_offchain_funds_sent"]);
    expect(w.burns).toEqual([TX]);
    expect(w.transfers).toEqual(["transfer"]);
    await pollWithdrawals(deps);
    expect(w.burns).toEqual([TX]);
    expect(w.transfers).toEqual(["transfer"]);
    expect(w.rpc).toHaveLength(2);
  });
});
