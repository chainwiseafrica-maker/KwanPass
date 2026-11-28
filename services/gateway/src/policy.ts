/**
 * What the public relay will pay fees for. Contract auth is still enforced
 * on-chain; this policy only stops the sponsor fund paying for arbitrary calls.
 */
import { Address, StrKey, xdr } from "@stellar/stellar-sdk";

export interface RelayPolicy {
  /** contract id -> allowed function names */
  contracts: Record<string, Set<string>>;
  /** smart-account wasm hashes (hex) the relay will deploy or invoke */
  smartAccountWasmHashes: Set<string>;
  /** functions allowed on smart-account contracts themselves */
  smartAccountFunctions: Set<string>;
  maxAuthEntries: number;
  maxFuncBytes: number;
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
      return allowed.has(fn) ? { ok: true, kind: "invoke", contract, fn } : { ok: false, reason: `function ${fn} is not sponsored` };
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

export function policyFromConfig(cfg: {
  fareEngine: string;
  taxiTariff: string;
  settlement: string;
  kghsSac: string;
  smartAccountWasmHashes: string[];
}): RelayPolicy {
  return {
    contracts: {
      // ops_* need the scoped on-chain ops role (granted by scripts/grant-ops-role.sh); the
      // contract checks it, the relay only pays the fee.
      [cfg.fareEngine]: new Set(["tap", "tap_seq", "tap_batch", "top_up", "owner_block_card", "owner_withdraw", "ops_set_card_blocked", "ops_set_validator_active"]),
      [cfg.taxiTariff]: new Set(["pay_trip"]),
      [cfg.settlement]: new Set(["withdraw", "withdraw_amount"]),
      [cfg.kghsSac]: new Set(["transfer"]),
    },
    smartAccountWasmHashes: new Set(cfg.smartAccountWasmHashes.map((h) => h.toLowerCase())),
    smartAccountFunctions: new Set([
      "add_context_rule",
      "remove_context_rule",
      "add_signer",
      "remove_signer",
      "add_policy",
      "remove_policy",
      "update_context_rule_name",
      "update_context_rule_valid_until",
      "execute",
      "upgrade",
    ]),
    maxAuthEntries: 8,
    maxFuncBytes: 16_384,
  };
}
