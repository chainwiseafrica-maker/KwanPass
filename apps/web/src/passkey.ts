/**
 * Rider passkey wallet: an OpenZeppelin smart account deployed per rider by the
 * Smart Account Kit (WebAuthn passkey signer, no seed phrase). Deploys and every
 * wallet call go through the KwanPass relay, so riders never hold XLM.
 * The kit is loaded lazily, like the wallet kit in wallet.ts.
 */
import type { KwanpassClients } from "@kwanpass/clients";

type KitModule = typeof import("smart-account-kit");
type Kit = InstanceType<KitModule["SmartAccountKit"]>;

let kitPromise: Promise<Kit> | null = null;

export function passkeySupported(): boolean {
  return typeof window !== "undefined" && "PublicKeyCredential" in window;
}

export function relayUrl(clients: KwanpassClients): string {
  if (!clients.config.gateway) throw new Error("The KwanPass gateway is not configured for this network.");
  return `${clients.config.gateway.url.replace(/\/$/, "")}/api/relay`;
}

export function loadKit(clients: KwanpassClients): Promise<Kit> {
  kitPromise ??= (async () => {
    const sa = clients.config.smartAccount;
    if (!sa) throw new Error("Passkey wallets are not configured for this network.");
    // The kit (and its WebAuthn helpers) expect Node's Buffer; install it only when the kit loads.
    const { Buffer } = await import("buffer");
    (globalThis as { Buffer?: unknown }).Buffer ??= Buffer;
    const { SmartAccountKit, IndexedDBStorage } = await import("smart-account-kit");
    return new SmartAccountKit({
      rpcUrl: clients.config.rpcUrl,
      networkPassphrase: clients.config.networkPassphrase,
      accountWasmHash: sa.accountWasmHash,
      webauthnVerifierAddress: sa.webauthnVerifier,
      relayerUrl: relayUrl(clients),
      storage: new IndexedDBStorage(),
    });
  })();
  kitPromise.catch(() => {
    kitPromise = null;
  });
  return kitPromise;
}

/** Silent restore of a stored session. Returns the wallet C-address or null. */
export async function restorePasskeyWallet(clients: KwanpassClients): Promise<string | null> {
  const kit = await loadKit(clients);
  try {
    const restored = await kit.connectWallet();
    return restored ? kit.contractId ?? null : null;
  } catch {
    return null;
  }
}

export async function createPasskeyWallet(clients: KwanpassClients, name: string): Promise<{ contractId: string; hash?: string }> {
  const kit = await loadKit(clients);
  const created = await kit.createWallet("KwanPass", name, { autoSubmit: true, nickname: name });
  const sent = created.submitResult;
  if (sent && !sent.success) throw new Error(sent.error.message || "The wallet could not be created.");
  return { contractId: created.contractId, hash: sent?.hash };
}

export async function connectPasskeyWallet(clients: KwanpassClients): Promise<string> {
  const kit = await loadKit(clients);
  await kit.connectWallet({ prompt: true });
  if (!kit.contractId) throw new Error("No passkey wallet was found on this device.");
  return kit.contractId;
}

export async function disconnectPasskeyWallet(clients: KwanpassClients): Promise<void> {
  const kit = await loadKit(clients);
  await kit.disconnect();
}

async function submit(clients: KwanpassClients, tx: Parameters<Kit["signAndSubmit"]>[0]): Promise<string> {
  const kit = await loadKit(clients);
  const res = await kit.signAndSubmit(tx);
  if (!res.success) throw new Error(res.error.message || "The network did not accept the transaction.");
  if (!res.hash) throw new Error("The relay returned no transaction hash.");
  return res.hash;
}

function simOptions(clients: KwanpassClients) {
  if (!clients.config.gateway) throw new Error("The KwanPass gateway is not configured for this network.");
  return { publicKey: clients.config.gateway.simSource, timeoutInSeconds: 90 };
}

/** Freeze a lost card from the rider's own passkey wallet. Only operations can unfreeze it. */
export async function freezeCard(clients: KwanpassClients, owner: string, card: bigint): Promise<string> {
  const tx = await clients.fare.owner_block_card({ owner, card }, simOptions(clients));
  return submit(clients, tx);
}

/** Move stored value from the card back into the rider's wallet (works on a frozen card). */
export async function withdrawFromCard(clients: KwanpassClients, owner: string, card: bigint, amount: bigint): Promise<string> {
  const tx = await clients.fare.owner_withdraw({ owner, card, to: owner, amount }, simOptions(clients));
  return submit(clients, tx);
}
