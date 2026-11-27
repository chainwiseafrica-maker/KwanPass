import {
  createClients,
  defaultNetwork,
  parseGhs,
  readPending,
  signerFromSecret,
  submitTopUp,
  submitWithdraw,
  submitWithdrawAmount,
  type PublicConfig,
} from "@kwanpass/clients";
import { Horizon } from "@stellar/stellar-sdk";
import type { CashoutRole } from "./store.js";

export interface ChainPort {
  topUp(card: bigint, amount: bigint): Promise<{ hash: string }>;
  pending(role: CashoutRole): Promise<bigint>;
  withdraw(role: CashoutRole, amount: bigint): Promise<{ hash: string; amount: bigint; recipient: string }>;
  poolBalance?(): Promise<bigint>;
}

export function networkFromEnv(env: Record<string, string | undefined>): PublicConfig {
  const fare = env.FARE_ENGINE;
  const settlement = env.SETTLEMENT;
  const taxi = env.TAXI_TARIFF;
  const kghs = env.KGHS_SAC;
  if (!fare || !settlement || !taxi || !kghs) return defaultNetwork;
  return {
    ...defaultNetwork,
    rpcUrl: env.RPC_URL || defaultNetwork.rpcUrl,
    networkPassphrase: env.NETWORK_PASSPHRASE || defaultNetwork.networkPassphrase,
    contracts: {
      kghsSac: kghs,
      fareEngine: fare,
      taxiTariff: taxi,
      settlement,
    },
    accounts: {
      admin: env.ADMIN || defaultNetwork.accounts.admin,
      issuer: env.ISSUER || defaultNetwork.accounts.issuer,
      pool: env.POOL || defaultNetwork.accounts.pool,
      validator: env.VALIDATOR1 || defaultNetwork.accounts.validator,
      operator: env.OPERATOR1 || defaultNetwork.accounts.operator,
      driver: env.DRIVER1 || defaultNetwork.accounts.driver,
      union: env.UNION1 || defaultNetwork.accounts.union,
      platform: env.PLATFORM || defaultNetwork.accounts.platform,
    },
  };
}

export function createChain(env: Record<string, string | undefined>): ChainPort {
  const network = networkFromEnv(env);
  const clients = createClients(network);
  const poolSecret = required(env, "POOL_SECRET");
  const driverSecret = required(env, "DRIVER_SECRET");
  const operatorSecret = required(env, "OPERATOR_SECRET");
  const pool = signerFromSecret(poolSecret, network.networkPassphrase);
  const driver = signerFromSecret(driverSecret, network.networkPassphrase);
  const operator = signerFromSecret(operatorSecret, network.networkPassphrase);
  const horizon = new Horizon.Server(env.HORIZON_URL || "https://horizon-testnet.stellar.org");
  if (pool.publicKey !== network.accounts.pool) {
    throw new Error("POOL_SECRET does not match the published pool account.");
  }
  if (driver.publicKey !== network.accounts.driver) {
    throw new Error("DRIVER_SECRET does not match the published driver account.");
  }
  if (operator.publicKey !== network.accounts.operator) {
    throw new Error("OPERATOR_SECRET does not match the published operator account.");
  }
  return {
    async topUp(card, amount) {
      const sent = await submitTopUp(clients, pool, card, amount);
      return { hash: sent.hash };
    },
    async pending(role) {
      const who = role === "driver" ? driver.publicKey : operator.publicKey;
      if (!who) throw new Error("The cash-out account is not configured.");
      return readPending(clients, who);
    },
    async withdraw(role, amount) {
      const signer = role === "driver" ? driver : operator;
      const who = signer.publicKey ?? "";
      const pending = await readPending(clients, who);
      if (amount <= 0n) throw new Error("Enter an amount greater than zero.");
      if (amount > pending) throw new Error("That amount is above the pending balance.");
      const sent = amount === pending
        ? await submitWithdraw(clients, signer)
        : await submitWithdrawAmount(clients, signer, amount);
      if (sent.result !== amount) {
        throw new Error("The network moved a different amount than the one requested.");
      }
      return {
        hash: sent.hash,
        amount: sent.result,
        recipient: who,
      };
    },
    async poolBalance() {
      const account = await horizon.loadAccount(network.accounts.pool);
      return kghsBalance(account.balances, network.accounts.issuer);
    },
  };
}

function kghsBalance(balances: Horizon.HorizonApi.BalanceLine[], issuer: string): bigint {
  for (const row of balances) {
    if (row.asset_type !== "credit_alphanum4" && row.asset_type !== "credit_alphanum12") continue;
    if (row.asset_code === "KGHS" && row.asset_issuer === issuer) return parseGhs(row.balance);
  }
  return 0n;
}

function required(env: Record<string, string | undefined>, key: string): string {
  const value = env[key];
  if (!value) throw new Error(`${key} is missing. Keep it in the server env, not in the web app.`);
  return value;
}
