import { StellarWalletsKit } from "@creit.tech/stellar-wallets-kit/sdk";
import { defaultModules } from "@creit.tech/stellar-wallets-kit/modules/utils";
import { Networks } from "@creit.tech/stellar-wallets-kit/types";
import type { AccountSigner } from "@kwanpass/clients";

let started = false;

export function ensureWallet(): void {
  if (started) return;
  StellarWalletsKit.init({
    modules: defaultModules(),
    network: Networks.TESTNET,
  });
  started = true;
}

export async function connectWallet(): Promise<string> {
  ensureWallet();
  const { address } = await StellarWalletsKit.authModal();
  return address;
}

export async function disconnectWallet(): Promise<void> {
  if (!started) return;
  await StellarWalletsKit.disconnect();
}

export function walletSigner(address: string, passphrase: string): AccountSigner {
  ensureWallet();
  return {
    publicKey: address,
    signTransaction: (xdr: string) =>
      StellarWalletsKit.signTransaction(xdr, { address, networkPassphrase: passphrase }),
    signAuthEntry: (entry: string) =>
      StellarWalletsKit.signAuthEntry(entry, { address, networkPassphrase: passphrase }),
  };
}
