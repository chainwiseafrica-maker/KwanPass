import { spawnSync } from "node:child_process";
import { chmodSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = process.argv[2];
if (!source) {
  console.error("Usage: node scripts/apply-demo-env.mjs <demo.env>");
  process.exit(1);
}

const SECRET_NAMES = {
  admin: "ADMIN_SECRET",
  issuer: "ISSUER_SECRET",
  pool: "POOL_SECRET",
  validator1: "VALIDATOR_SECRET",
  operator1: "OPERATOR_SECRET",
  driver1: "DRIVER_SECRET",
  union1: "UNION_SECRET",
  platform: "PLATFORM_SECRET",
};

function parseEnv(text) {
  const values = {};
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq < 0) continue;
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    values[trimmed.slice(0, eq).trim()] = value;
  }
  return values;
}

const env = parseEnv(readFileSync(source, "utf8"));
const required = ["POOL_SECRET", "DRIVER_SECRET", "OPERATOR_SECRET", "ADMIN_SECRET", "VALIDATOR_SECRET", "WEBHOOK_SECRET", "FARE_ENGINE", "SETTLEMENT", "TAXI_TARIFF", "KGHS_SAC"];
for (const key of required) {
  if (!env[key]) {
    console.error(`demo env is missing ${key}`);
    process.exit(1);
  }
}

const secretLines = [
  "ADMIN_SECRET",
  "ISSUER_SECRET",
  "POOL_SECRET",
  "VALIDATOR_SECRET",
  "OPERATOR_SECRET",
  "DRIVER_SECRET",
  "UNION_SECRET",
  "PLATFORM_SECRET",
  "WEBHOOK_SECRET",
].filter((key) => env[key]);

const dotEnv = [
  "# Generated from a demo.env file. Gitignored. Do not print this file.",
  ...secretLines.map((key) => `${key}=${env[key]}`),
  "API_PORT=8788",
  "PUBLIC_API_URL=http://127.0.0.1:8788",
  "RATE_LIMIT_PER_MINUTE=60",
  "APP_ORIGINS=http://127.0.0.1:5173,http://localhost:5173,http://127.0.0.1:4173",
  `DATABASE_PATH=${env.DATABASE_PATH || ""}`,
  `ANCHOR_SEP24_URL=${env.ANCHOR_SEP24_URL || ""}`,
  `ANCHOR_WEB_AUTH_URL=${env.ANCHOR_WEB_AUTH_URL || ""}`,
  `ANCHOR_ASSET_CODE=${env.ANCHOR_ASSET_CODE || ""}`,
  `ANCHOR_ASSET_ISSUER=${env.ANCHOR_ASSET_ISSUER || ""}`,
  `ALLOW_DEMO_TOPUP=${env.ALLOW_DEMO_TOPUP || ""}`,
  ...["ADMIN", "ISSUER", "POOL", "VALIDATOR1", "OPERATOR1", "DRIVER1", "UNION1", "PLATFORM", "KGHS_ASSET", "KGHS_SAC", "SETTLEMENT", "FARE_ENGINE", "TAXI_TARIFF"].map(
    (key) => `${key}=${env[key] || ""}`,
  ),
  "",
].join("\n");

const publicKeys = [
  "ADMIN",
  "ISSUER",
  "POOL",
  "VALIDATOR1",
  "OPERATOR1",
  "DRIVER1",
  "UNION1",
  "PLATFORM",
  "KGHS_ASSET",
  "KGHS_SAC",
  "SETTLEMENT",
  "FARE_ENGINE",
  "TAXI_TARIFF",
  ...Object.keys(env).filter((key) => key.endsWith("_TX")),
];
const testnet = `${publicKeys.filter((key) => env[key]).map((key) => `${key}=${env[key]}`).join("\n")}\n`;

writeFileSync(path.join(root, ".env"), dotEnv, { mode: 0o600 });
chmodSync(path.join(root, ".env"), 0o600);
writeFileSync(path.join(root, ".env.testnet"), testnet, { mode: 0o600 });
chmodSync(path.join(root, ".env.testnet"), 0o600);

const configDir = process.env.STELLAR_CONFIG_DIR || path.join(root, ".stellar-cli");
if (spawnSync("stellar", ["--version"], { encoding: "utf8" }).status === 0) {
  for (const [name, key] of Object.entries(SECRET_NAMES)) {
    const secret = env[key];
    if (!secret) continue;
    const child = spawnSync(
      "stellar",
      ["--config-dir", configDir, "keys", "add", name, "--secret-key", "--overwrite", "-q"],
      { input: `${secret}\n`, encoding: "utf8" },
    );
    if (child.status !== 0) {
      console.error(`Could not import identity ${name}.`);
      process.exit(1);
    }
  }
} else {
  console.error("stellar CLI is not on PATH. Wrote .env files and skipped identity import.");
}

const config = spawnSync("node", [path.join(root, "scripts/write-public-config.mjs")], { cwd: root, encoding: "utf8" });
if (config.status !== 0) {
  console.error(config.stderr || "Could not write the public Testnet config.");
  process.exit(config.status ?? 1);
}
console.log("Wrote .env, .env.testnet, and the public Testnet config.");
