import { createHash } from "node:crypto";
import type { rpc } from "@stellar/stellar-sdk";
import type { WasmLookup } from "./policy.js";

/** Wasm hash (hex) of a deployed contract: sha256 of its code, read from RPC (cached). */
export function rpcWasmLookup(server: rpc.Server, ttlMs = 10 * 60_000): WasmLookup {
  const cache = new Map<string, { hash: string | null; at: number }>();
  return async (contractId) => {
    const hit = cache.get(contractId);
    if (hit && Date.now() - hit.at < ttlMs) return hit.hash;
    let hash: string | null = null;
    try {
      const wasm = await server.getContractWasmByContractId(contractId);
      hash = createHash("sha256").update(wasm).digest("hex");
    } catch {
      hash = null;
    }
    cache.set(contractId, { hash, at: Date.now() });
    return hash;
  };
}
