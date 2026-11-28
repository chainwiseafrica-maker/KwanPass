import type { AccountSigner } from "@kwanpass/clients";

/**
 * The wallet kit (about 600 kB with its wallet modules) loads the first time someone connects
 * or signs, not with the page. Pages that only read the ledger never download it.
 */
type Kit = typeof import("@creit.tech/stellar-wallets-kit/sdk").StellarWalletsKit;

let kit: Promise<Kit> | null = null;

function loadKit(): Promise<Kit> {
  kit ??= (async () => {
    const [{ StellarWalletsKit }, { defaultModules }, { Networks }] = await Promise.all([
      import("@creit.tech/stellar-wallets-kit/sdk"),
      import("@creit.tech/stellar-wallets-kit/modules/utils"),
      import("@creit.tech/stellar-wallets-kit/types"),
    ]);
    StellarWalletsKit.init({ modules: defaultModules(), network: Networks.TESTNET });
    return StellarWalletsKit;
  })();
  kit.catch(() => {
    kit = null; // let the next attempt retry after a failed download
  });
  return kit;
}

export async function connectWallet(): Promise<string> {
  const wallets = await loadKit();
  const { address } = await wallets.authModal();
  return address;
}

export async function disconnectWallet(): Promise<void> {
  if (!kit) return;
  await (await kit).disconnect();
}

export function walletSigner(address: string, passphrase: string): AccountSigner {
  return {
    publicKey: address,
    signTransaction: async (xdr: string) =>
      (await loadKit()).signTransaction(xdr, { address, networkPassphrase: passphrase }),
    signAuthEntry: async (entry: string) =>
      (await loadKit()).signAuthEntry(entry, { address, networkPassphrase: passphrase }),
  };
}
