import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const env = Object.fromEntries(
  readFileSync(path.join(root, ".env.testnet"), "utf8")
    .split("\n")
    .filter((line) => line.includes("=") && !line.trim().startsWith("#"))
    .map((line) => {
      const index = line.indexOf("=");
      return [line.slice(0, index).trim(), line.slice(index + 1).trim()];
    }),
);

const config = {
  rpcUrl: "https://soroban-testnet.stellar.org",
  networkPassphrase: "Test SDF Network ; September 2015",
  contracts: {
    kghsSac: env.KGHS_SAC,
    fareEngine: env.FARE_ENGINE,
    taxiTariff: env.TAXI_TARIFF,
    settlement: env.SETTLEMENT,
  },
  accounts: {
    admin: env.ADMIN,
    issuer: env.ISSUER,
    pool: env.POOL,
    validator: env.VALIDATOR1,
    operator: env.OPERATOR1,
    driver: env.DRIVER1,
    union: env.UNION1,
    platform: env.PLATFORM,
  },
  tariff: { version: 1, mode: 1 },
  modes: { bus: 1, train: 2 },
};

const json = `${JSON.stringify(config, null, 2)}\n`;
writeFileSync(path.join(root, "packages/kwanpass-clients/src/default-network.json"), json);
writeFileSync(path.join(root, "apps/web/public/kwanpass.config.json"), json);
console.log("Wrote public Testnet config");
