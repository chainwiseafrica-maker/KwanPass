import { execFileSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Keypair } from "@stellar/stellar-sdk";
import { defaultNetwork, type PublicConfig } from "@kwanpass/clients";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

export interface DemoSecrets {
  admin: string;
  pool: string;
  validator: string;
  driver: string;
  operator: string;
}

function parseEnv(text: string): Record<string, string> {
  const values: Record<string, string> = {};
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq < 0) continue;
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    values[trimmed.slice(0, eq).trim()] = value;
  }
  return values;
}

function secretFromCli(name: string): string {
  const configDir = process.env.STELLAR_CONFIG_DIR || path.join(repoRoot, ".stellar-cli");
  if (!existsSync(path.join(configDir, "identity", `${name}.toml`))) return "";
  try {
    return execFileSync("stellar", ["--config-dir", configDir, "keys", "secret", name], {
      encoding: "utf8",
    }).trim();
  } catch {
    return "";
  }
}

function readEnvFile(): Record<string, string> {
  const file = path.join(repoRoot, ".env");
  if (!existsSync(file)) return {};
  return parseEnv(readFileSync(file, "utf8"));
}

export function loadWebhookSecret(): string {
  const env = { ...readEnvFile(), ...process.env };
  const secret = env.WEBHOOK_SECRET || "";
  if (!secret) {
    throw new Error("WEBHOOK_SECRET is missing. Keep it in the server env.");
  }
  return secret;
}

export function paymentApiBase(): string {
  const env = { ...readEnvFile(), ...process.env };
  if (env.PUBLIC_API_URL) return env.PUBLIC_API_URL.replace(/\/$/, "");
  const host = (env.PAYMENT_API_HOST || "").trim().replace(/\/$/, "");
  if (host) return host.startsWith("http") ? host : `https://${host}`;
  return "http://127.0.0.1:8788";
}

export function loadDemoSecrets(config: PublicConfig = defaultNetwork): DemoSecrets {
  const env = { ...readEnvFile(), ...process.env };
  const secrets: DemoSecrets = {
    admin: env.ADMIN_SECRET || secretFromCli("admin"),
    pool: env.POOL_SECRET || secretFromCli("pool"),
    validator: env.VALIDATOR_SECRET || secretFromCli("validator1"),
    driver: env.DRIVER_SECRET || secretFromCli("driver1"),
    operator: env.OPERATOR_SECRET || secretFromCli("operator1"),
  };
  const expected: Record<keyof DemoSecrets, string> = {
    admin: config.accounts.admin,
    pool: config.accounts.pool,
    validator: config.accounts.validator,
    driver: config.accounts.driver,
    operator: config.accounts.operator,
  };
  for (const role of Object.keys(expected) as (keyof DemoSecrets)[]) {
    if (!secrets[role]) {
      throw new Error(`Demo key for ${role} is missing. Copy .env.example to .env and run scripts/export-demo-env.sh.`);
    }
    const derived = Keypair.fromSecret(secrets[role]).publicKey();
    if (derived !== expected[role]) {
      throw new Error(`Demo key for ${role} does not match the published Testnet account.`);
    }
  }
  return secrets;
}
