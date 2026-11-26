import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dest = process.argv[2];
if (!dest) {
  console.error("Usage: node scripts/capture-demo-env.mjs <demo.env>");
  process.exit(1);
}

const configDir = process.env.STELLAR_CONFIG_DIR || path.join(root, ".stellar-cli");
const identities = [
  ["admin", "ADMIN_SECRET"],
  ["issuer", "ISSUER_SECRET"],
  ["pool", "POOL_SECRET"],
  ["validator1", "VALIDATOR_SECRET"],
  ["operator1", "OPERATOR_SECRET"],
  ["driver1", "DRIVER_SECRET"],
  ["union1", "UNION_SECRET"],
  ["platform", "PLATFORM_SECRET"],
];

function secretOf(name) {
  const child = spawnSync("stellar", ["--config-dir", configDir, "keys", "secret", name], { encoding: "utf8" });
  if (child.status !== 0) {
    console.error(`Could not read identity ${name}.`);
    process.exit(1);
  }
  return child.stdout.trim();
}

function parseEnv(text) {
  const values = {};
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq < 0) continue;
    values[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim();
  }
  return values;
}

const testnetPath = path.join(root, ".env.testnet");
if (!existsSync(testnetPath)) {
  console.error("missing .env.testnet. Run scripts/testnet-setup.sh first.");
  process.exit(1);
}
const testnet = parseEnv(readFileSync(testnetPath, "utf8"));
const previous = existsSync(dest) ? parseEnv(readFileSync(dest, "utf8")) : {};
const webhook = previous.WEBHOOK_SECRET || randomBytes(32).toString("hex");

const lines = [
  "# Testnet demo deployment. Signing seeds stay out of git.",
  ...identities.map(([name, key]) => `${key}=${secretOf(name)}`),
  `WEBHOOK_SECRET=${webhook}`,
  "API_PORT=8788",
  "PUBLIC_API_URL=http://127.0.0.1:8788",
  "RPC_URL=https://soroban-testnet.stellar.org",
  "NETWORK_PASSPHRASE=Test SDF Network ; September 2015",
  ...Object.entries(testnet).map(([key, value]) => `${key}=${value}`),
  "",
];
writeFileSync(dest, lines.join("\n"), { mode: 0o600 });
chmodSync(dest, 0o600);
console.log(`Wrote demo env (${identities.length} signing seeds, secrets not printed) to ${dest}`);
