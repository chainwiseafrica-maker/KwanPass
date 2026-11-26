import { existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { formatGhs } from "@kwanpass/clients";
import { createApp, DEFAULT_ORIGINS, type Sep24Port } from "./app.js";
import { createChain, networkFromEnv } from "./chain.js";
import { assertDemoNetwork, demoPolicyFromEnv } from "./demo.js";
import { stdoutLog } from "./log.js";
import { startSep24Deposit } from "./sep24.js";
import { PaymentStore } from "./store.js";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

function parseEnv(text: string): Record<string, string> {
  const values: Record<string, string> = {};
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

function loadEnv(): Record<string, string | undefined> {
  const file = path.join(repoRoot, ".env");
  const fromFile = existsSync(file) ? parseEnv(readFileSync(file, "utf8")) : {};
  return { ...fromFile, ...process.env };
}

const env = loadEnv();
const port = Number(env.PORT || env.API_PORT || 8788);
const host = env.HOST || "127.0.0.1";
const publicBaseUrl = (env.PUBLIC_API_URL || env.RENDER_EXTERNAL_URL || `http://127.0.0.1:${port}`).replace(/\/$/, "");
const databasePath = env.DATABASE_PATH || path.join(repoRoot, "services/api/data/kwanpass.sqlite");
const webhookSecret = env.WEBHOOK_SECRET;
if (!webhookSecret) {
  throw new Error("WEBHOOK_SECRET is missing. Add it to the server env.");
}

const network = networkFromEnv(env);
const demo = demoPolicyFromEnv(env);
if (demo) assertDemoNetwork(network.networkPassphrase, network.rpcUrl);
const chain = createChain(env);
const anchor = env.ANCHOR_SEP24_URL?.trim();
const sep24: Sep24Port | null = anchor
  ? {
      async start(input) {
        const secret = env.POOL_SECRET;
        if (!secret) return { error: "POOL_SECRET is missing." };
        return startSep24Deposit({
          transferServer: anchor,
          webAuthEndpoint: env.ANCHOR_WEB_AUTH_URL,
          secret,
          assetCode: env.ANCHOR_ASSET_CODE || "KGHS",
          assetIssuer: env.ANCHOR_ASSET_ISSUER || env.ISSUER,
          amount: input.amount || formatGhs(0n),
          networkPassphrase: network.networkPassphrase,
        });
      },
    }
  : null;

if (databasePath !== ":memory:") {
  mkdirSync(path.dirname(databasePath), { recursive: true });
}

const allowedOrigins = (env.APP_ORIGINS ?? DEFAULT_ORIGINS.join(","))
  .split(",")
  .map((item) => item.trim())
  .filter((item) => item.length > 0);

const server = createApp({
  store: PaymentStore.open(databasePath),
  chain,
  webhookSecret,
  publicBaseUrl,
  sep24,
  rateLimitPerMinute: Number(env.RATE_LIMIT_PER_MINUTE ?? 60),
  log: stdoutLog,
  allowedOrigins,
  signerReady: true,
  demo,
});

server.listen(port, host, () => {
  stdoutLog("info", "api.listening", { port, host, demo: Boolean(demo), sep24: Boolean(sep24), network: "testnet" });
});
