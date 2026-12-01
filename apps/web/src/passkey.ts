/**
 * Rider passkey wallet: an OpenZeppelin smart account deployed per rider by the
 * Smart Account Kit (WebAuthn passkey signer, no seed phrase). Deploys and every
 * wallet call go through the KwanPass relay, so riders never hold XLM.
 * The kit is loaded lazily, like the wallet kit in wallet.ts.
 */
import { randomTripHash, type KwanpassClients } from "@kwanpass/clients";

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

/** Offer ES256 and RS256 so Bitwarden and other authenticators accept the create prompt. */
function withPubKeyCredParams<T>(run: () => Promise<T>): Promise<T> {
  const credentials = typeof navigator !== "undefined" ? navigator.credentials : undefined;
  const original = credentials?.create?.bind(credentials);
  if (!credentials || !original) return run();
  credentials.create = ((options?: CredentialCreationOptions) => {
    const publicKey = options?.publicKey;
    if (publicKey) {
      publicKey.pubKeyCredParams = [
        { type: "public-key", alg: -7 },
        { type: "public-key", alg: -257 },
      ];
    }
    return original(options);
  }) as CredentialsContainer["create"];
  return run().finally(() => {
    credentials.create = original;
  });
}

export async function createPasskeyWallet(clients: KwanpassClients, name: string): Promise<{ contractId: string; hash?: string }> {
  return withPubKeyCredParams(async () => {
    const kit = await loadKit(clients);
    const created = await kit.createWallet("KwanPass", name, { autoSubmit: true, nickname: name });
    const sent = created.submitResult;
    if (sent && !sent.success) throw new Error(sent.error.message || "The wallet could not be created.");
    return { contractId: created.contractId, hash: sent?.hash };
  });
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

export async function passkeySubmit(clients: KwanpassClients, tx: Parameters<Kit["signAndSubmit"]>[0]): Promise<string> {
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
  return passkeySubmit(clients, tx);
}

/** Move stored value off an open card. A blocked card returns CardBlocked; ops refunds the stored recovery address. */
export async function withdrawFromCard(clients: KwanpassClients, owner: string, card: bigint, amount: bigint): Promise<string> {
  const tx = await clients.fare.owner_withdraw({ owner, card, to: owner, amount }, simOptions(clients));
  return passkeySubmit(clients, tx);
}

/** Owner names the only address ops may refund this card to. Rejected while the card is blocked. */
export async function setRecoveryAddress(clients: KwanpassClients, owner: string, card: bigint, recovery: string): Promise<string> {
  const tx = await clients.fare.owner_set_recovery({ owner, card, recovery }, simOptions(clients));
  return passkeySubmit(clients, tx);
}

/**
 * Sign in on a page that needs a signer (Driver, Ops): the stored session first, then the
 * device's passkey picker. Returns null when this device has no KwanPass passkey yet.
 */
export async function signInWithPasskey(clients: KwanpassClients): Promise<string | null> {
  const kit = await loadKit(clients);
  try {
    await kit.connectWallet({ prompt: true });
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error);
    if (/not ?allowed|cancel|abort|no (passkey|credential)|not found/i.test(text)) return null;
    throw error;
  }
  return kit.contractId ?? null;
}

/** End a taxi trip from the driver's passkey wallet: pay_trip with the driver as signer. */
export async function payTripWithPasskey(
  clients: KwanpassClients,
  driver: string,
  card: bigint,
  metres: number,
  waitSecs: number,
): Promise<{ hash: string; charged: bigint }> {
  const tx = await clients.taxi.pay_trip(
    {
      driver,
      card,
      version: clients.config.tariff.version,
      mode: clients.config.tariff.mode,
      metres,
      wait_secs: waitSecs,
      trip_hash: randomTripHash(),
    },
    simOptions(clients),
  );
  const charged = BigInt(tx.result as bigint | number);
  return { hash: await passkeySubmit(clients, tx), charged };
}

/** Settlement payout to the signer's own passkey wallet. "all" calls withdraw. */
export async function withdrawWithPasskey(
  clients: KwanpassClients,
  recipient: string,
  amount: bigint | "all",
): Promise<{ hash: string; amount: bigint }> {
  const tx =
    amount === "all"
      ? await clients.settlement.withdraw({ recipient }, simOptions(clients))
      : await clients.settlement.withdraw_amount({ recipient, amount }, simOptions(clients));
  const paid = BigInt(tx.result as bigint | number);
  return { hash: await passkeySubmit(clients, tx), amount: paid };
}

/** True when the admin has granted this address the scoped ops role on the FareEngine. */
export async function hasOpsRole(clients: KwanpassClients, who: string): Promise<boolean> {
  const tx = await clients.fare.is_ops({ who });
  return Boolean(tx.result);
}

export async function opsSetCardBlocked(clients: KwanpassClients, ops: string, card: bigint, blocked: boolean): Promise<string> {
  const tx = await clients.fare.ops_set_card_blocked({ ops, card, blocked }, simOptions(clients));
  return passkeySubmit(clients, tx);
}

export async function opsSetValidatorActive(clients: KwanpassClients, ops: string, validator: string, active: boolean): Promise<string> {
  const tx = await clients.fare.ops_set_validator_active({ ops, validator, active }, simOptions(clients));
  return passkeySubmit(clients, tx);
}

/** Pay the card's whole balance to the recovery address stored before the block. No destination argument. */
export async function opsRefund(clients: KwanpassClients, caller: string, card: bigint): Promise<string> {
  const tx = await clients.fare.ops_refund({ caller, card }, simOptions(clients));
  return passkeySubmit(clients, tx);
}
