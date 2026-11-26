import { Keypair, rpc } from "@stellar/stellar-sdk";
import { KeypairSigner, type ClientOptions } from "@stellar/stellar-sdk/contract";
import { Client as FareEngineClient } from "../generated/fare-engine/src/index.js";
import { Client as SettlementClient } from "../generated/settlement/src/index.js";
import { Client as TaxiTariffClient } from "../generated/taxi-tariff/src/index.js";
import type { PublicConfig } from "./network.js";

export type AccountSigner = Pick<ClientOptions, "publicKey" | "signTransaction" | "signAuthEntry">;

export interface KwanpassClients {
  config: PublicConfig;
  server: rpc.Server;
  fare: FareEngineClient;
  taxi: TaxiTariffClient;
  settlement: SettlementClient;
}

export function createClients(config: PublicConfig): KwanpassClients {
  const server = new rpc.Server(config.rpcUrl);
  const common = {
    rpcUrl: config.rpcUrl,
    networkPassphrase: config.networkPassphrase,
    server,
  };
  return {
    config,
    server,
    fare: new FareEngineClient({ ...common, contractId: config.contracts.fareEngine }),
    taxi: new TaxiTariffClient({ ...common, contractId: config.contracts.taxiTariff }),
    settlement: new SettlementClient({ ...common, contractId: config.contracts.settlement }),
  };
}

export function signerFromSecret(secret: string, networkPassphrase: string): AccountSigner {
  const keypair = Keypair.fromSecret(secret);
  const signer = new KeypairSigner(keypair, networkPassphrase);
  return {
    publicKey: keypair.publicKey(),
    signTransaction: signer,
    signAuthEntry: (entry, opts) => signer.signAuthEntry(entry, opts),
  };
}

export function writeOptions(signer: AccountSigner): AccountSigner & { timeoutInSeconds: number } {
  return { ...signer, timeoutInSeconds: 90 };
}
