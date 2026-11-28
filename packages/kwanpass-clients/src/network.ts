import raw from "./default-network.json" with { type: "json" };

export const TESTNET_RPC_URL = "https://soroban-testnet.stellar.org";
export const TESTNET_PASSPHRASE = "Test SDF Network ; September 2015";

export interface PublicConfig {
  rpcUrl: string;
  networkPassphrase: string;
  contracts: {
    kghsSac: string;
    fareEngine: string;
    taxiTariff: string;
    settlement: string;
  };
  accounts: {
    admin: string;
    issuer: string;
    pool: string;
    validator: string;
    operator: string;
    driver: string;
    union: string;
    platform: string;
  };
  tariff: { version: number; mode: number };
  modes: { bus: number; train: number };
  /** KwanPass gateway (fee-sponsored relay, card binding, SEP-24). Absent = Stellar-native flows off. */
  gateway?: { url: string; simSource: string };
  /** Smart Account Kit (passkey wallets) testnet deployment. */
  smartAccount?: { accountWasmHash: string; webauthnVerifier: string; nativeTokenContract: string };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function requiredString(source: Record<string, unknown>, key: string): string {
  const value = source[key];
  if (typeof value !== "string" || value.length === 0) {
    throw new Error(`Network config is missing ${key}.`);
  }
  return value;
}

function requiredAddress(source: Record<string, unknown>, key: string, prefix: "C" | "G"): string {
  const value = requiredString(source, key);
  if (!value.startsWith(prefix)) {
    throw new Error(`Network config ${key} is not a ${prefix} address.`);
  }
  return value;
}

export function parsePublicConfig(value: unknown): PublicConfig {
  if (!isRecord(value) || !isRecord(value.contracts) || !isRecord(value.accounts)) {
    throw new Error("Network config is incomplete.");
  }
  if (!isRecord(value.tariff) || !isRecord(value.modes)) {
    throw new Error("Network config is missing tariff or modes.");
  }
  const rpcUrl = requiredString(value, "rpcUrl");
  const networkPassphrase = requiredString(value, "networkPassphrase");
  if (networkPassphrase !== TESTNET_PASSPHRASE) {
    throw new Error("KwanPass is configured for Stellar Testnet only.");
  }
  const bus = value.modes.bus;
  const train = value.modes.train;
  if (bus !== 1 || train !== 2) {
    throw new Error("Bus mode must be 1 and train mode must be 2.");
  }
  return {
    rpcUrl,
    networkPassphrase,
    contracts: {
      kghsSac: requiredAddress(value.contracts, "kghsSac", "C"),
      fareEngine: requiredAddress(value.contracts, "fareEngine", "C"),
      taxiTariff: requiredAddress(value.contracts, "taxiTariff", "C"),
      settlement: requiredAddress(value.contracts, "settlement", "C"),
    },
    accounts: {
      admin: requiredAddress(value.accounts, "admin", "G"),
      issuer: requiredAddress(value.accounts, "issuer", "G"),
      pool: requiredAddress(value.accounts, "pool", "G"),
      validator: requiredAddress(value.accounts, "validator", "G"),
      operator: requiredAddress(value.accounts, "operator", "G"),
      driver: requiredAddress(value.accounts, "driver", "G"),
      union: requiredAddress(value.accounts, "union", "G"),
      platform: requiredAddress(value.accounts, "platform", "G"),
    },
    tariff: {
      version: Number(value.tariff.version),
      mode: Number(value.tariff.mode),
    },
    modes: { bus: 1, train: 2 },
    ...optionalStellar(value),
  };
}

function optionalStellar(value: Record<string, unknown>): Pick<PublicConfig, "gateway" | "smartAccount"> {
  const out: Pick<PublicConfig, "gateway" | "smartAccount"> = {};
  if (isRecord(value.gateway)) {
    out.gateway = { url: requiredString(value.gateway, "url"), simSource: requiredAddress(value.gateway, "simSource", "G") };
  }
  if (isRecord(value.smartAccount)) {
    out.smartAccount = {
      accountWasmHash: requiredString(value.smartAccount, "accountWasmHash"),
      webauthnVerifier: requiredAddress(value.smartAccount, "webauthnVerifier", "C"),
      nativeTokenContract: requiredAddress(value.smartAccount, "nativeTokenContract", "C"),
    };
  }
  return out;
}

export const defaultNetwork = parsePublicConfig(raw);

export function explorerTx(hash: string): string {
  return `https://stellar.expert/explorer/testnet/tx/${hash}`;
}

export function explorerContract(id: string): string {
  return `https://stellar.expert/explorer/testnet/contract/${id}`;
}
