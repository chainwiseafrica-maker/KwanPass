import { createHmac } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { rpc, Networks, Keypair, scValToNative } from "@stellar/stellar-sdk";
import { KycDirectory, keypairAuthSigner, prepareSponsoredCall, signSponsoredCall, type Customer, type CustomerInput, type KycPersist } from "@kwanpass/clients";
import { channelsSubmitter } from "./channels.js";
import { loadEnv, required } from "./env.js";
import { rpcAccountBootstrap } from "./accounts.js";
import { policyFromConfig } from "./policy.js";
import { createGateway } from "./server.js";
import { PoolWatcher, topUpRefArgs } from "./watcher.js";
import { rpcWasmLookup } from "./wasm.js";

// Smart Account Kit (OpenZeppelin stellar-accounts) builds accepted for rider wallets.
const SMART_ACCOUNT_WASM = [
  "c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1", // stellar-accounts v0.8.0
  "203e2970d9fed24fb5fca2e0aeebb3c1e4648b76dd6601567178e6474c9fec6f", // v0.7.3
  "1b5f4534a76322da2ad7c745f6900857a6802b0ca79850c35a03561df997785a", // stellar-contracts@1e513890
];

const env = loadEnv();
const log = (event: string, data: Record<string, unknown>) => console.log(JSON.stringify({ t: new Date().toISOString(), event, ...data }));
const rpcUrl = env.RPC_URL ?? "https://soroban-testnet.stellar.org";
const networkPassphrase = env.NETWORK_PASSPHRASE ?? Networks.TESTNET;
const server = new rpc.Server(rpcUrl);
const cfg = {
  fareEngine: required(env, "FARE_ENGINE"),
  taxiTariff: required(env, "TAXI_TARIFF"),
  settlement: required(env, "SETTLEMENT"),
  kghsSac: required(env, "KGHS_SAC"),
  smartAccountWasmHashes: (env.SMART_ACCOUNT_WASM_HASHES?.split(",") ?? SMART_ACCOUNT_WASM).map((s) => s.trim()),
  taxiDrivers: (env.TAXI_DRIVERS ?? "").split(",").map((s) => s.trim()).filter(Boolean),
};
const submitter = channelsSubmitter(required(env, "CHANNELS_BASE_URL"), required(env, "CHANNELS_API_KEY"));
const simSource = required(env, "SIM_SOURCE");
const kghs = { code: env.KGHS_CODE ?? "KGHS", issuer: required(env, "KGHS_ISSUER") };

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

async function bootKyc(): Promise<KycDirectory> {
  const dbUrl = env.KYC_DATABASE_URL || env.DATABASE_URL;
  if (dbUrl) {
    const { postgresKycPersist } = await import("./kyc-pg.js");
    const persist = await postgresKycPersist(dbUrl);
    const file = env.KYC_STORE ?? path.resolve("data/kyc.json");
    if (persist.load().length === 0) {
      try {
        const fromFile = JSON.parse(readFileSync(file, "utf8")) as Customer[];
        if (fromFile.length) persist.save(fromFile);
      } catch {
        // No file yet.
      }
    }
    log("kyc_store", { backend: "postgres", rows: persist.load().length });
    return new KycDirectory(persist);
  }
  log("kyc_store", { backend: "file", path: env.KYC_STORE ?? path.resolve("data/kyc.json") });
  return fileKyc(env.KYC_STORE ?? path.resolve("data/kyc.json"));
}

/** Same HS256 shape the anchor callback verifier checks. The secret stays in the environment. */
function callbackJwt(secret: string): string {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify({ iat: now, exp: now + 60, aud: "callback_api" })).toString("base64url");
  const sig = createHmac("sha256", secret).update(`${header}.${body}`).digest("base64url");
  return `${header}.${body}.${sig}`;
}

async function syncKyc(base: string, secret: string, input: CustomerInput): Promise<void> {
  const res = await fetch(`${base.replace(/\/$/, "")}/callbacks/customer`, {
    method: "PUT",
    headers: { "content-type": "application/json", authorization: `Bearer ${callbackJwt(secret)}` },
    body: JSON.stringify(input),
  });
  if (!res.ok) throw new Error(`anchor kyc ${res.status}`);
}

async function bootCardsRemote(): Promise<import("./cards.js").CardsRemotePersist | undefined> {
  const dbUrl = env.KYC_DATABASE_URL || env.DATABASE_URL;
  if (!dbUrl) return undefined;
  const { loadCardsStoreFromPostgres, saveCardsStoreToPostgres } = await import("./cards-pg.js");
  let cache = await loadCardsStoreFromPostgres(dbUrl);
  log("cards_store", { backend: "postgres", owners: Object.keys(cache.byOwner).length });
  let writeChain: Promise<void> = Promise.resolve();
  return {
    load: () => ({
      byOwner: { ...cache.byOwner },
      audit: cache.audit.slice(),
    }),
    save(store) {
      cache = {
        byOwner: { ...store.byOwner },
        audit: store.audit.slice(),
      };
      writeChain = writeChain
        .then(() => saveCardsStoreToPostgres(dbUrl, cache))
        .catch((error) => {
          console.error(JSON.stringify({ event: "cards_pg_save_failed", message: error instanceof Error ? error.message : "save failed" }));
        });
    },
  };
}

async function main(): Promise<void> {
  const kyc = await bootKyc();
  const issuedCardsRemote = await bootCardsRemote();
  const kycDurable = Boolean(env.KYC_DATABASE_URL || env.DATABASE_URL);
  let watcher: PoolWatcher | null = null;
  const gateway = createGateway({
    creditReceipt: (hash) => watcher?.receiptForPayment(hash) ?? null,
    rpcUrl,
    networkPassphrase,
    simSource,
    fareEngine: cfg.fareEngine,
    policy: policyFromConfig(cfg),
    wasmOf: rpcWasmLookup(server),
    submitter,
    allowedOrigins: (env.ALLOWED_ORIGINS ?? "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173").split(","),
    adminSecret: env.ADMIN_SECRET,
    cardProofSecret: env.CARD_PROOF_SECRET,
    poolSecret: env.POOL_SECRET,
    anchorHomeDomain: env.ANCHOR_HOME_DOMAIN,
    kghs,
    relayPerMinute: Number(env.RELAY_PER_MINUTE ?? 30),
    trustProxyHops: Number(env.TRUST_PROXY_HOPS ?? 2),
    deployPerDay: Number(env.DEPLOY_PER_DAY ?? 25),
    issuedCardsPath: env.ISSUED_CARDS ?? path.resolve("data/issued-cards.json"),
    issuedCardsRemote,
    issuePerHour: Number(env.ISSUE_PER_HOUR ?? 10),
    opsInviteCode: env.OPS_INVITE_CODE || undefined,
    enableDemoOps: env.ENABLE_DEMO_OPS === "1",
    demoOpsPassphrase: env.DEMO_OPS_PASSPHRASE || undefined,
    adminPublic: env.ADMIN_PUBLIC || (env.ADMIN_SECRET ? Keypair.fromSecret(env.ADMIN_SECRET).publicKey() : undefined),
    // Enrol when DEMO_VALIDATOR_ENROL=1, or when Testnet demo ops is on (starter env cap).
    ...((env.DEMO_VALIDATOR_ENROL === "1" || env.ENABLE_DEMO_OPS === "1")
      && (env.DEMO_OPERATOR || env.OPERATOR)
      && (env.FUNDER_SECRET || env.POOL_SECRET)
      ? {
          enrolmentEnabled: true,
          demoOperator: env.DEMO_OPERATOR || env.OPERATOR!,
          accounts: rpcAccountBootstrap({ rpcUrl, networkPassphrase, funderSecret: (env.FUNDER_SECRET || env.POOL_SECRET)!, startingXlm: env.DEVICE_START_XLM ?? "2" }),
          enrolPerHour: Number(env.ENROL_PER_HOUR ?? 10),
          enrolPerDay: Number(env.ENROL_PER_DAY ?? 200),
        }
      : {}),
    log,
    kyc,
    kycDurable,
    kycSync: env.ANCHOR_BUSINESS_URL && env.CALLBACK_API_SECRET ? (input) => syncKyc(env.ANCHOR_BUSINESS_URL!, env.CALLBACK_API_SECRET!, input) : undefined,
  });

  const port = Number(env.PORT ?? 8790);
  gateway.listen(port, env.HOST ?? "127.0.0.1", () => log("gateway_listening", { port }));

  if (env.POOL_SECRET && env.WATCH_POOL !== "0") {
    const pool = Keypair.fromSecret(env.POOL_SECRET);
    watcher = new PoolWatcher({
      horizonUrl: env.HORIZON_URL ?? "https://horizon-testnet.stellar.org",
      pool: pool.publicKey(),
      assetCode: kghs.code,
      assetIssuer: kghs.issuer,
      statePath: env.WATCHER_STATE ?? path.resolve("data/pool-watcher.json"),
      getTransaction: async (hash) => {
        const tx = await server.getTransaction(hash);
        return { status: tx.status };
      },
      log,
      async credit(payment, ref) {
        const call = await prepareSponsoredCall({
          rpcUrl,
          networkPassphrase,
          simSource,
          contractId: cfg.fareEngine,
          method: "top_up_ref",
          args: topUpRefArgs(pool.publicKey(), payment, ref),
          server,
        });
        const credited = call.retval ? Boolean(scValToNative(call.retval)) : false;
        const auth = await signSponsoredCall(call, { [pool.publicKey()]: keypairAuthSigner(env.POOL_SECRET!, networkPassphrase) });
        const res = await submitter.submit(call.func, auth);
        return { hash: res.hash, credited };
      },
    });
    watcher.start(Number(env.WATCH_INTERVAL_MS ?? 5000));
  }
}

main().catch((error) => {
  console.error(JSON.stringify({ event: "gateway_boot_failed", message: error instanceof Error ? error.message : String(error) }));
  process.exit(1);
});
