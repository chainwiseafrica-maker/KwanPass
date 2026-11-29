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
});
