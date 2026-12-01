import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { KycDirectory, type Customer, type KycPersist } from "@kwanpass/clients";
import { Asset, Networks } from "@stellar/stellar-sdk";
import { cashOutReady, horizonTreasury } from "./cash.js";
import { horizonIncomingPayments, pollWithdrawals } from "./withdraw.js";
import { loadEnv, required } from "./env.js";
import { Paystack } from "./paystack.js";
import { PlatformClient } from "./platform.js";
import { createAnchorServer } from "./server.js";
import { horizonFloatReady, horizonPayer, horizonReceivable } from "./stellar.js";
import { DepositStore } from "./store.js";

const env = loadEnv();
const log = (event: string, data: Record<string, unknown>) => console.log(JSON.stringify({ t: new Date().toISOString(), event, ...data }));
const issuer = required(env, "KGHS_ISSUER");
const paystackSecret = required(env, "PAYSTACK_SECRET_KEY");
const asset = new Asset("KGHS", issuer);
const withdrawEnabled = cashOutReady({ PAYSTACK_SECRET_KEY: paystackSecret, ISSUER_SECRET: env.ISSUER_SECRET });
function fileKyc(file: string): KycDirectory {
  const persist: KycPersist = {
    load() {
      try {
        return JSON.parse(readFileSync(file, "utf8")) as Customer[];
      } catch {
        return [];
      }
    },
    save(rows) {
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, JSON.stringify(rows));
    },
  };
  return new KycDirectory(persist);
}

const port = Number(env.ANCHOR_PORT ?? 8092);
const store = new DepositStore(env.ANCHOR_DB ?? path.resolve("data/anchor.sqlite"));
const platform = new PlatformClient(env.PLATFORM_API_URL ?? "http://127.0.0.1:8085", required(env, "PLATFORM_API_SECRET"));
const paystack = new Paystack(paystackSecret);
const treasury = withdrawEnabled
  ? horizonTreasury({
      horizonUrl: env.HORIZON_URL ?? "https://horizon-testnet.stellar.org",
      networkPassphrase: Networks.TESTNET,
      issuerSecret: env.ISSUER_SECRET ?? "",
      distributionSecret: required(env, "DISTRIBUTION_SECRET"),
      asset,
      payments: {
        get: (ref) => store.chainPayment(ref),
        put: (ref, hash) => store.rememberChainPayment(ref, hash),
      },
    })
  : undefined;
const server = createAnchorServer({
  store,
  platform,
  paystack,
  payer: horizonPayer({
    horizonUrl: env.HORIZON_URL ?? "https://horizon-testnet.stellar.org",
    networkPassphrase: Networks.TESTNET,
    distributionSecret: required(env, "DISTRIBUTION_SECRET"),
    asset,
  }),
  canReceive: horizonReceivable({ horizonUrl: env.HORIZON_URL ?? "https://horizon-testnet.stellar.org", asset }),
  floatReady: env.DISTRIBUTION_ACCOUNT
    ? horizonFloatReady({
        horizonUrl: env.HORIZON_URL ?? "https://horizon-testnet.stellar.org",
        asset,
        distributionAccount: env.DISTRIBUTION_ACCOUNT,
      })
    : undefined,
  withdrawEnabled,
  treasury,
  assetId: `stellar:KGHS:${issuer}`,
  log,
  publicUrl: (env.BUSINESS_PUBLIC_URL ?? `http://localhost:${port}`).replace(/\/$/, ""),
  interactiveJwtSecret: required(env, "SEP24_INTERACTIVE_JWT_SECRET"),
  callbackSecret: required(env, "CALLBACK_API_SECRET"),
  sessionSecret: required(env, "ANCHOR_SESSION_SECRET"),
  paystackSecret,
  testMode: paystackSecret.startsWith("sk_test_"),
  // The anchor pays with Networks.TESTNET above; point the success link at the matching explorer.
  explorerBase: "https://stellar.expert/explorer/testnet",
  networkLabel: "Testnet",
  distributionAccount: env.DISTRIBUTION_ACCOUNT,
  kyc: fileKyc(env.KYC_STORE ?? path.resolve("data/kyc.json")),
});
const distributionAccount = env.DISTRIBUTION_ACCOUNT;
const issuerAccount = asset.getIssuer();
if (withdrawEnabled && treasury && distributionAccount && issuerAccount) {
  const watch = () =>
    pollWithdrawals({
      store,
      distributionAccount,
      assetCode: asset.getCode(),
      assetIssuer: issuerAccount,
      payments: (cursor) => horizonIncomingPayments(env.HORIZON_URL ?? "https://horizon-testnet.stellar.org")(distributionAccount, cursor),
      platform,
      treasury,
      paystack,
      log,
    }).catch((error: unknown) => log("withdraw_watch_error", { message: error instanceof Error ? error.message : "watch failed" }));
  setInterval(watch, 15_000);
  void watch();
}
// 0.0.0.0 so the Anchor Platform container can reach /callbacks via host.docker.internal.
server.listen(port, env.ANCHOR_HOST ?? "0.0.0.0", () => log("anchor_listening", { port }));
