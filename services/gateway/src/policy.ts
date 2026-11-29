/**
 * What the public relay will pay fees for. Contract auth is still enforced
 * on-chain; this policy only stops the sponsor fund paying for arbitrary calls.
 */
import { Address, scValToNative, StrKey, xdr } from "@stellar/stellar-sdk";

export interface RelayPolicy {
  /** contract id -> allowed function names */
  contracts: Record<string, Set<string>>;
  /** smart-account wasm hashes (hex) the relay will deploy or invoke */
  smartAccountWasmHashes: Set<string>;
  /** functions allowed on smart-account contracts themselves */
  smartAccountFunctions: Set<string>;
  maxAuthEntries: number;
  maxFuncBytes: number;
  /** TaxiTariff.pay_trip guard rails (G-03). `contract` is the TaxiTariff id. */
  taxi?: {
    contract: string;
    /** If non-empty, only these drivers (C… or G…) are sponsored. Otherwise any approved passkey wallet. */
    drivers: Set<string>;
    maxMetres: number;
    maxWaitSecs: number;
  };
}

export type PolicyDecision =
  | { ok: true; kind: "invoke"; contract: string; fn: string }
  | { ok: true; kind: "deploy"; wasmHash: string }
  | { ok: true; kind: "smart-account"; contract: string; fn: string }
  | { ok: false; reason: string };

export type WasmLookup = (contractId: string) => Promise<string | null>;

export async function checkHostFunction(
  policy: RelayPolicy,
  funcB64: string,
  authB64: string[],
  wasmOf: WasmLookup,
): Promise<PolicyDecision> {
  if (typeof funcB64 !== "string" || funcB64.length === 0) return { ok: false, reason: "func is required" };
  if (Buffer.byteLength(funcB64, "base64") > policy.maxFuncBytes) return { ok: false, reason: "func too large" };
  if (!Array.isArray(authB64) || authB64.length > policy.maxAuthEntries) return { ok: false, reason: "too many auth entries" };
  let func: xdr.HostFunction;
  try {
    func = xdr.HostFunction.fromXDR(funcB64, "base64");
    for (const a of authB64) xdr.SorobanAuthorizationEntry.fromXDR(a, "base64");
  } catch {
    return { ok: false, reason: "invalid XDR" };
  }
  const kind = func.type;
  if (func.type === "hostFunctionTypeInvokeContract") {
    const args = func.invokeContract;
    const contract = Address.fromScAddress(args.contractAddress).toString();
    const fn = args.functionName.toString();
    const allowed = policy.contracts[contract];
    if (allowed) {
      if (!allowed.has(fn)) return { ok: false, reason: `function ${fn} is not sponsored` };
      if (policy.taxi && contract === policy.taxi.contract && fn === "pay_trip") {
        const refused = await checkPayTrip(policy.taxi, args.args, wasmOf, policy.smartAccountWasmHashes);
        if (refused) return { ok: false, reason: refused };
      }
      return { ok: true, kind: "invoke", contract, fn };
    }
    if (StrKey.isValidContract(contract) && policy.smartAccountFunctions.has(fn)) {
      const hash = await wasmOf(contract);
      if (hash && policy.smartAccountWasmHashes.has(hash)) return { ok: true, kind: "smart-account", contract, fn };
    }
    return { ok: false, reason: "contract is not sponsored" };
  }
  if (func.type === "hostFunctionTypeCreateContractV2" || func.type === "hostFunctionTypeCreateContract") {
    const exec = func.type === "hostFunctionTypeCreateContractV2" ? func.createContractV2.executable : func.createContract.executable;
    if (exec.type !== "contractExecutableWasm") return { ok: false, reason: "only wasm deploys are sponsored" };
    const hash = Buffer.from(exec.wasmHash.toBytes()).toString("hex");
    return policy.smartAccountWasmHashes.has(hash) ? { ok: true, kind: "deploy", wasmHash: hash } : { ok: false, reason: "wasm is not an approved smart account" };
  }
  return { ok: false, reason: `${kind} is not sponsored` };
}

/** pay_trip(driver, card, version, mode, metres, wait_secs, trip_hash): returns a refusal reason or null. */
async function checkPayTrip(
  taxi: NonNullable<RelayPolicy["taxi"]>,
  args: xdr.ScVal[],
  wasmOf: WasmLookup,
  approvedWasm: Set<string>,
): Promise<string | null> {
  if (args.length !== 7) return "pay_trip needs 7 arguments";
  let driver: string;
  try {
    driver = scValToNative(args[0]) as string;
  } catch {
    return "pay_trip driver is not an address";
  }
  const metres = Number(scValToNative(args[4]));
  const wait = Number(scValToNative(args[5]));
  if (!Number.isFinite(metres) || metres < 0 || metres > taxi.maxMetres) return `pay_trip metres must be 0..${taxi.maxMetres}`;
  if (!Number.isFinite(wait) || wait < 0 || wait > taxi.maxWaitSecs) return `pay_trip wait_secs must be 0..${taxi.maxWaitSecs}`;
  if (taxi.drivers.size > 0) return taxi.drivers.has(driver) ? null : "driver is not on the sponsored driver list";
  // Default: a KwanPass passkey wallet (approved smart-account wasm), never a bare account.
  const hash = StrKey.isValidContract(driver) ? await wasmOf(driver) : null;
  return hash && approvedWasm.has(hash) ? null : "driver must be a KwanPass passkey wallet";
}

export function policyFromConfig(cfg: {
  fareEngine: string;
  taxiTariff: string;
  settlement: string;
  kghsSac: string;
  smartAccountWasmHashes: string[];
  /** Optional comma-free list of sponsored taxi drivers (TAXI_DRIVERS). Empty = any approved passkey wallet. */
  taxiDrivers?: string[];
}): RelayPolicy {
  return {
    contracts: {
      // Exactly the functions the web app sends through the relay (apps/web/src/device-tx.ts,
      // NfcTapPanel.tsx, passkey.ts). Anything else (tap, top_up, KGHS transfer, admin calls,
      // upgrade) is paid by whoever calls it. ops_* and owner_* still check the signer on-chain.
      // ops_refund has no destination argument: the contract pays the stored recovery address.
      [cfg.fareEngine]: new Set([
        "tap_seq",
        "tap_batch",
        "owner_block_card",
        "owner_withdraw",
        "owner_set_recovery",
        "ops_set_card_blocked",
        "ops_set_validator_active",
        "ops_refund",
      ]),
      [cfg.taxiTariff]: new Set(["pay_trip", "authorize_tap"]),
      [cfg.settlement]: new Set(["withdraw", "withdraw_amount"]),
    },
    smartAccountWasmHashes: new Set(cfg.smartAccountWasmHashes.map((h) => h.toLowerCase())),
    // Wallet-maintenance calls on the rider's own smart account. `execute` (arbitrary inner call),
    // `upgrade` and policy changes are NOT sponsored: no KwanPass flow uses them (G-02).
    smartAccountFunctions: new Set([
      "add_context_rule",
      "remove_context_rule",
      "add_signer",
      "remove_signer",
      "update_context_rule_name",
      "update_context_rule_valid_until",
    ]),
    maxAuthEntries: 8,
    maxFuncBytes: 16_384,
    taxi: { contract: cfg.taxiTariff, drivers: new Set(cfg.taxiDrivers ?? []), maxMetres: 200_000, maxWaitSecs: 7_200 },
  };
}
