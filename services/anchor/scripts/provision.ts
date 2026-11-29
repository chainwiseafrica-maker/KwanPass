/**
 * One-time (idempotent) provisioning for the anchor on testnet. Run by deploy/bootstrap.sh
 * inside the anchor image, with /work/.env and /work/generated mounted.
 *  - creates + funds the SEP-10 signing account and the KGHS distribution account
 *  - adds the KGHS trustline on the distribution account
 *  - if ISSUER_SECRET is present, tops the distribution float up to FLOAT_KGHS
 *  - renders the Anchor Platform config (assets.yaml, stellar.toml)
 * Secrets are written back into /work/.env only. Nothing is printed except public addresses.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { Asset, Horizon, Keypair, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { parseEnvText } from "../src/env.js";

const work = process.env.WORK_DIR ?? "/work";
const envPath = `${work}/.env`;
const text = readFileSync(envPath, "utf8");
const env = parseEnvText(text);
const horizonUrl = env.HORIZON_URL || "https://horizon-testnet.stellar.org";
const server = new Horizon.Server(horizonUrl);
const issuer = env.KGHS_ISSUER;
const host = env.PUBLIC_HOST;
if (!issuer || !host) throw new Error("KGHS_ISSUER and PUBLIC_HOST must be set in .env");
const kghs = new Asset(env.KGHS_CODE || "KGHS", issuer);
const floatKghs = Number(process.env.FLOAT_KGHS ?? 10000);

function setEnv(key: string, value: string): void {
  const re = new RegExp(`^${key}=.*$`, "m");
  const current = readFileSync(envPath, "utf8");
  writeFileSync(envPath, re.test(current) ? current.replace(re, `${key}=${value}`) : `${current.trimEnd()}\n${key}=${value}\n`, { mode: 0o600 });
}

async function exists(addr: string): Promise<boolean> {
  try {
    await server.loadAccount(addr);
    return true;
  } catch {
    return false;
  }
}

async function ensureAccount(label: string, secretKey: string): Promise<Keypair> {
  let secret = env[secretKey];
  if (!secret) {
    secret = Keypair.random().secret();
    setEnv(secretKey, secret);
  }
  const kp = Keypair.fromSecret(secret);
  if (!(await exists(kp.publicKey()))) {
    const res = await fetch(`https://friendbot.stellar.org?addr=${kp.publicKey()}`);
    if (!res.ok) throw new Error(`friendbot could not fund ${label}: ${res.status}`);
    console.log(`funded ${label} ${kp.publicKey()}`);
  }
  return kp;
}

async function submit(source: Keypair, op: ReturnType<typeof Operation.payment> | ReturnType<typeof Operation.changeTrust>) {
  const account = await server.loadAccount(source.publicKey());
  const tx = new TransactionBuilder(account, { fee: "1000", networkPassphrase: Networks.TESTNET }).addOperation(op).setTimeout(60).build();
  tx.sign(source);
  await server.submitTransaction(tx);
}

function balanceOf(account: { balances: Horizon.HorizonApi.BalanceLine[] }, code: string, iss: string): number {
  const b = account.balances.find((x) => "asset_code" in x && x.asset_code === code && "asset_issuer" in x && x.asset_issuer === iss);
  return b ? Number(b.balance) : -1;
}

const sep10 = await ensureAccount("SEP-10 signing account", "SEP10_SIGNING_SEED");
const dist = await ensureAccount("distribution account", "DISTRIBUTION_SECRET");

let distAcc = await server.loadAccount(dist.publicKey());
if (balanceOf(distAcc, kghs.code, issuer) < 0) {
  await submit(dist, Operation.changeTrust({ asset: kghs }));
  console.log("distribution account now trusts KGHS");
  distAcc = await server.loadAccount(dist.publicKey());
}
const have = balanceOf(distAcc, kghs.code, issuer);
if (have < floatKghs) {
  if (env.ISSUER_SECRET) {
    const iss = Keypair.fromSecret(env.ISSUER_SECRET);
    if (iss.publicKey() !== issuer) throw new Error("ISSUER_SECRET does not match KGHS_ISSUER");
    await submit(iss, Operation.payment({ destination: dist.publicKey(), asset: kghs, amount: String(floatKghs - have) }));
    console.log(`moved ${floatKghs - have} KGHS float to the distribution account`);
  } else {
    console.log(`ACTION: the distribution account ${dist.publicKey()} holds ${have} KGHS. Send it ${floatKghs - have} KGHS from the issuer, or set ISSUER_SECRET and re-run bootstrap.`);
  }
}

if (env.POOL_SECRET) {
  const pool = Keypair.fromSecret(env.POOL_SECRET);
  const poolAcc = await server.loadAccount(pool.publicKey());
  if (balanceOf(poolAcc, kghs.code, issuer) < 0) console.log(`WARNING: pool account ${pool.publicKey()} has no KGHS trustline; deposits will fail until it adds one.`);
}

// Render the Anchor Platform config.
const templates = process.env.TEMPLATE_DIR ?? "/app/services/anchor/platform/config";
mkdirSync(`${work}/generated`, { recursive: true });
const vars: Record<string, string> = {
  DISTRIBUTION_ACCOUNT: dist.publicKey(),
  SEP10_ACCOUNT: sep10.publicKey(),
  ANCHOR_URL: `https://${host}`,
  KGHS_ISSUER: issuer,
};
for (const name of ["assets.yaml", "stellar.toml"]) {
  const out = readFileSync(`${templates}/${name}.template`, "utf8").replace(/\$\{(\w+)\}/g, (_, k: string) => {
    if (!(k in vars)) throw new Error(`template ${name} needs ${k}`);
    return vars[k];
  });
  writeFileSync(`${work}/generated/${name}`, out);
}
// The issuer secret is only needed once.
if (env.ISSUER_SECRET) setEnv("ISSUER_SECRET", "");
console.log(`anchor ready: https://${host}  signing=${sep10.publicKey()}  distribution=${dist.publicKey()}`);
