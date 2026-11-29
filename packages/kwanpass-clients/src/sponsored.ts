/**
 * Fee-sponsored Soroban calls.
 *
 * The signer never pays fees and never needs an XLM balance. We simulate the
 * call from a neutral, funded "simulation source" account so every required
 * signer's authorization comes back as an address-credential auth entry. Each
 * signer signs only its own auth entries (a device key, a driver key, a passkey
 * smart wallet, or a back-office key). The host function plus the signed auth
 * entries are then posted to our relay, which forwards them to the OpenZeppelin
 * Channels relayer. A channel account becomes the transaction source and the
 * Channels fund pays the fee.
 */
import {
  Account,
  Address,
  Contract,
  Keypair,
  TransactionBuilder,
  authorizeEntry,
  rpc,
  xdr,
} from "@stellar/stellar-sdk";

export interface SponsoredCall {
  /** base64 HostFunction XDR */
  func: string;
  /** unsigned auth entries, as returned by simulation */
  auth: xdr.SorobanAuthorizationEntry[];
  /** simulated return value */
  retval: xdr.ScVal | undefined;
  /** latest ledger at simulation time, for signature expiry */
  latestLedger: number;
}

export interface RelayResult {
  hash: string;
  status?: string;
  transactionId?: string;
}

/** Signs one auth entry. Return the signed entry. */
export type AuthSigner = (
  entry: xdr.SorobanAuthorizationEntry,
  validUntilLedger: number,
) => Promise<xdr.SorobanAuthorizationEntry>;

/** How many ledgers (~5 s each) an auth signature stays valid. */
export const AUTH_TTL_LEDGERS = 60;

export async function prepareSponsoredCall(opts: {
  rpcUrl: string;
  networkPassphrase: string;
  simSource: string;
  contractId: string;
  method: string;
  args: xdr.ScVal[];
  server?: rpc.Server;
}): Promise<SponsoredCall> {
  const server = opts.server ?? new rpc.Server(opts.rpcUrl, { allowHttp: opts.rpcUrl.startsWith("http://") });
  const source = await server.getAccount(opts.simSource);
  const tx = new TransactionBuilder(new Account(source.accountId(), source.sequenceNumber()), {
    fee: "100",
    networkPassphrase: opts.networkPassphrase,
  })
    .addOperation(new Contract(opts.contractId).call(opts.method, ...opts.args))
    .setTimeout(60)
    .build();
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) {
    throw new Error(sim.error);
  }
  const op = tx.operations[0] as unknown as { func: xdr.HostFunction };
  return {
    func: op.func.toXDR("base64"),
    auth: sim.result?.auth ?? [],
    retval: sim.result?.retval,
    latestLedger: sim.latestLedger,
  };
}

/** Address (G… or C…) that must sign this auth entry, or null for source-account credentials. */
export function authEntryAddress(entry: xdr.SorobanAuthorizationEntry): string | null {
  const creds = entry.credentials;
  switch (creds.type) {
    case "sorobanCredentialsAddress":
      return Address.fromScAddress(creds.address.address).toString();
    case "sorobanCredentialsAddressV2":
      return Address.fromScAddress(creds.addressV2.address).toString();
    case "sorobanCredentialsAddressWithDelegates":
      return Address.fromScAddress(creds.addressWithDelegates.addressCredentials.address).toString();
    default:
      return null;
  }
}

export function keypairAuthSigner(secret: string, networkPassphrase: string): AuthSigner {
  const kp = Keypair.fromSecret(secret);
  return (entry, validUntil) => authorizeEntry(entry, kp, validUntil, networkPassphrase);
}

/**
 * Sign every auth entry that belongs to one of `signers` (keyed by address).
 * Throws if an entry needs a signer we do not have, so we never submit a
 * transaction that is certain to fail.
 */
export async function signSponsoredCall(
  call: SponsoredCall,
  signers: Record<string, AuthSigner>,
  ttlLedgers = AUTH_TTL_LEDGERS,
): Promise<string[]> {
  const validUntil = call.latestLedger + ttlLedgers;
  const out: string[] = [];
  for (const entry of call.auth) {
    const address = authEntryAddress(entry);
    if (address === null) {
      throw new Error("Simulation returned source-account auth; use a neutral simulation source.");
    }
    const signer = signers[address];
    if (!signer) {
      throw new Error(`Missing signature for ${address}.`);
    }
    const signed = await signer(entry, validUntil);
    out.push(signed.toXDR("base64"));
  }
  return out;
}

export class TransactionFailed extends Error {
  readonly hash: string;
  readonly outcome: "FAILED" | "TIMEOUT";
  constructor(hash: string, outcome: "FAILED" | "TIMEOUT") {
    super(outcome === "FAILED" ? `Transaction ${hash} failed on the ledger.` : `Transaction ${hash} was not confirmed before the timeout.`);
    this.name = "TransactionFailed";
    this.hash = hash;
    this.outcome = outcome;
  }
}

export interface TxLookup {
  getTransaction(hash: string): Promise<{ status: string; returnValue?: xdr.ScVal }>;
}

export interface ConfirmOptions {
  timeoutMs?: number;
  pollMs?: number;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

const DEFAULT_CONFIRM_TIMEOUT_MS = 30_000;
const DEFAULT_CONFIRM_POLL_MS = 500;

/**
 * Poll RPC getTransaction until the hash is SUCCESS or FAILED, or the timeout
 * elapses. NOT_FOUND keeps polling. The simulated return value is not a result.
 */
export async function confirmTransaction(lookup: TxLookup, hash: string, opts: ConfirmOptions = {}): Promise<{ returnValue?: xdr.ScVal }> {
  const timeoutMs = opts.timeoutMs ?? DEFAULT_CONFIRM_TIMEOUT_MS;
  const pollMs = opts.pollMs ?? DEFAULT_CONFIRM_POLL_MS;
  const sleep = opts.sleep ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
  const now = opts.now ?? Date.now;
  const deadline = now() + timeoutMs;
  for (;;) {
    const tx = await lookup.getTransaction(hash);
    if (tx.status === "SUCCESS") return { returnValue: tx.returnValue };
    if (tx.status === "FAILED") throw new TransactionFailed(hash, "FAILED");
    if (now() >= deadline) throw new TransactionFailed(hash, "TIMEOUT");
    await sleep(pollMs);
  }
}

/** POST {func, auth} to the KwanPass relay (same shape the Smart Account Kit uses). */
export async function submitToRelay(relayUrl: string, func: string, auth: string[], fetchImpl: typeof fetch = fetch): Promise<RelayResult> {
  const response = await fetchImpl(relayUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ func, auth }),
  });
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  const root = (body ?? {}) as { success?: boolean; data?: Record<string, unknown>; error?: string; message?: string };
  if (!response.ok || root.success !== true) {
    throw new Error(root.message || root.error || `Relay failed with status ${response.status}`);
  }
  const data = root.data ?? {};
  if (typeof data.hash !== "string") throw new Error("Relay did not return a transaction hash.");
  return {
    hash: data.hash,
    status: typeof data.status === "string" ? data.status : undefined,
    transactionId: typeof data.transactionId === "string" ? data.transactionId : undefined,
  };
}

/** Simulate, sign the caller's auth entries and submit through the relay. */
export async function sponsoredInvoke(opts: {
  rpcUrl: string;
  networkPassphrase: string;
  simSource: string;
  relayUrl: string;
  contractId: string;
  method: string;
  args: xdr.ScVal[];
  signers: Record<string, AuthSigner>;
  fetchImpl?: typeof fetch;
  server?: rpc.Server;
  /** How long to wait for getTransaction after the relay returns a hash. */
  confirm?: ConfirmOptions;
}): Promise<RelayResult & { retval: xdr.ScVal | undefined }> {
  const server = opts.server ?? new rpc.Server(opts.rpcUrl, { allowHttp: opts.rpcUrl.startsWith("http://") });
  const call = await prepareSponsoredCall({ ...opts, server });
  const auth = await signSponsoredCall(call, opts.signers);
  const result = await submitToRelay(opts.relayUrl, call.func, auth, opts.fetchImpl);
  const confirmed = await confirmTransaction(server, result.hash, opts.confirm);
  return { ...result, retval: confirmed.returnValue ?? call.retval };
}
