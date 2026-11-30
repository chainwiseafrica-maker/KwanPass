#!/usr/bin/env node
// Testnet only. Reads public configuration from .env.testnet and signs with a
// runtime Stellar CLI identity; no secret material is stored or printed here.
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseEnv, promisify } from "node:util";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const RPC = "https://soroban-testnet.stellar.org";
const PASSPHRASE = "Test SDF Network ; September 2015";
const exec = promisify(execFile);

/** A stable receipt for one named card, independent of amount or process. */
export function paymentRefFor(fareEngine, name, card) {
  return createHash("sha256").update(JSON.stringify([
    "kwanpass-demo-seed-v1", PASSPHRASE, fareEngine, name, card,
  ])).digest("hex");
}

/** Simulation reads persistent PayRef on-chain, including after a restart.
 * top_up_ref itself protects the credit if another process wins the race.
 */
export async function creditDemoCard(client, credit) {
  if (!/^[1-9][0-9]*$/.test(credit.card) || BigInt(credit.card) > (1n << 64n) - 1n)
    throw new Error("DEMO_CARD must be a positive u64 card number.");
  if (!/^[1-9][0-9]*$/.test(credit.amount) || BigInt(credit.amount) > (1n << 127n) - 1n)
    throw new Error("DEMO_AMOUNT must be positive i128 stroops.");
  if (!/^[a-f0-9]{64}$/.test(credit.paymentRef))
    throw new Error("Payment reference must be 32 bytes of lowercase hex.");
  const fresh = await client.simulate(credit);
  if (fresh === false) return { status: "already-credited" };
  if (fresh !== true) throw new Error("Unexpected top_up_ref simulation result; nothing submitted.");
  const result = await client.submit(credit);
  if (typeof result.credited !== "boolean") throw new Error("Unexpected top_up_ref result; check Testnet before retrying.");
  return { status: result.credited ? "credited" : "already-credited", hash: result.hash };
}

export function createCliClient({ fareEngine, source, configDir }, run = exec) {
  if (!/^C[A-Z2-7]{55}$/.test(fareEngine ?? "")) throw new Error("FARE_ENGINE must be a public contract id.");
  // Only a local identity name, never a secret or seed phrase on the command line.
  if (!/^[a-z][a-z0-9_-]{0,63}$/.test(source ?? "")) throw new Error("DEMO_SOURCE must be a local Stellar identity name.");
  // Do not inherit network/signing overrides from the calling shell.
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("STELLAR_")));
  async function cli(args) {
    try { return await run("stellar", ["--config-dir", configDir, ...args], { cwd: ROOT, env }); }
    catch { throw new Error("Stellar CLI failed; verify the Testnet identity, KGHS funds and RPC. No automatic retry."); }
  }
  async function invoke(credit, send) {
    const { stdout: payer } = await cli(["keys", "public-key", source]);
    if (!/^G[A-Z2-7]{55}$/.test(payer.trim())) throw new Error("The demo identity must resolve to a public account.");
    const result = await cli([
      "contract", "invoke", "--rpc-url", RPC, "--network-passphrase", PASSPHRASE,
      "--source", source, "--id", fareEngine, `--send=${send}`, "--",
      "top_up_ref", "--payer", payer.trim(), "--card", credit.card,
      "--amount", credit.amount, "--payment_ref", credit.paymentRef,
    ]);
    let credited;
    try { credited = JSON.parse(result.stdout.trim()); }
    catch { throw new Error("Unreadable top_up_ref result; check Testnet before retrying."); }
    if (typeof credited !== "boolean") throw new Error("Non-boolean top_up_ref result; check Testnet before retrying.");
    const hash = result.stderr.match(/Signing transaction: ([a-f0-9]{64})/i)?.[1];
    return { credited, hash };
  }
  return {
    simulate: async (credit) => (await invoke(credit, "no")).credited,
    submit: (credit) => invoke(credit, "yes"),
  };
}

async function main() {
  let file = {};
  try { file = parseEnv(readFileSync(resolve(ROOT, ".env.testnet"), "utf8")); }
  catch (error) { if (error.code !== "ENOENT") throw new Error("Could not read .env.testnet."); }
  const config = { ...file, ...process.env };
  if ((config.STELLAR_NETWORK && config.STELLAR_NETWORK !== "testnet") ||
      (config.STELLAR_NETWORK_PASSPHRASE && config.STELLAR_NETWORK_PASSPHRASE !== PASSPHRASE) ||
      (config.STELLAR_RPC_URL && config.STELLAR_RPC_URL !== RPC))
    throw new Error("This seed only accepts Stellar Testnet and its public RPC.");
  const name = config.DEMO_NAME || "pitch-rider";
  if (!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(name)) throw new Error("DEMO_NAME must be a short lowercase demo label.");
  const card = config.DEMO_CARD || "";
  const amount = config.DEMO_AMOUNT || "500000000";
  const client = createCliClient({
    fareEngine: config.FARE_ENGINE,
    source: config.DEMO_SOURCE || "pool",
    configDir: config.STELLAR_CONFIG_DIR || resolve(ROOT, ".stellar-cli"),
  });
  const paymentRef = paymentRefFor(config.FARE_ENGINE, name, card);
  const result = await creditDemoCard(client, { card, amount, paymentRef });
  console.log(JSON.stringify({ name, card, amount, paymentRef, ...result }));
  if (result.hash) console.log(`https://stellar.expert/explorer/testnet/tx/${result.hash}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error) => { console.error(error.message); process.exitCode = 1; });
}
