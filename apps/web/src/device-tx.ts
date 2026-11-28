/**
 * Sponsored calls signed by this phone's own device key (validator role).
 * The relay (OpenZeppelin Channels, via services/gateway) pays every fee.
 */
import { sponsoredInvoke, type KwanpassClients, type TapBatchInput, type TapBatchOutput, statusCode } from "@kwanpass/clients";
import type { DeviceKey } from "./device-key";
import { relayEndpoint } from "./gateway";

async function base(clients: KwanpassClients, device: DeviceKey, method: string, args: import("@stellar/stellar-sdk").xdr.ScVal[]) {
  return sponsoredInvoke({
    rpcUrl: clients.config.rpcUrl,
    networkPassphrase: clients.config.networkPassphrase,
    simSource: clients.config.gateway!.simSource,
    relayUrl: relayEndpoint(clients),
    contractId: clients.config.contracts.fareEngine,
    method,
    args,
    signers: { [device.address]: device.sign },
  });
}

export interface DeviceTapResult {
  hash: string;
  charged: bigint;
  discounted: boolean;
  duplicate: boolean;
}

/** One tap. The same `seq` on a retry can never charge twice (FareEngine.tap_seq). */
export async function deviceTap(clients: KwanpassClients, device: DeviceKey, card: bigint, mode: number, km: number, seq: bigint): Promise<DeviceTapResult> {
  const { nativeToScVal, scValToNative } = await import("@stellar/stellar-sdk");
  const sent = await base(clients, device, "tap_seq", [
    nativeToScVal(device.address, { type: "address" }),
    nativeToScVal(card, { type: "u64" }),
    nativeToScVal(mode, { type: "u32" }),
    nativeToScVal(km, { type: "u32" }),
    nativeToScVal(seq, { type: "u64" }),
  ]);
  const result = (sent.retval ? scValToNative(sent.retval) : {}) as { charged?: bigint; discounted?: boolean; status?: unknown };
  const status = Array.isArray(result.status) ? String(result.status[0]) : String(result.status ?? "");
  return { hash: sent.hash, charged: BigInt(result.charged ?? 0n), discounted: Boolean(result.discounted), duplicate: status === "1" || status === "Duplicate" };
}

/** The offline outbox replay. Each row carries its own client_seq, so a replay is idempotent on-chain. */
export async function deviceTapBatch(clients: KwanpassClients, device: DeviceKey, taps: TapBatchInput[]): Promise<{ hash: string; results: TapBatchOutput[] }> {
  const { nativeToScVal, scValToNative, xdr } = await import("@stellar/stellar-sdk");
  const row = (t: TapBatchInput) =>
    xdr.ScVal.scvMap(
      // Soroban requires map keys in sorted order.
      [
        ["card", nativeToScVal(t.card, { type: "u64" })],
        ["client_seq", nativeToScVal(t.clientSeq, { type: "u64" })],
        ["km", nativeToScVal(t.km, { type: "u32" })],
        ["mode", nativeToScVal(t.mode, { type: "u32" })],
      ].map(([k, v]) => new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(k as string), val: v as import("@stellar/stellar-sdk").xdr.ScVal })),
    );
  const sent = await base(clients, device, "tap_batch", [nativeToScVal(device.address, { type: "address" }), xdr.ScVal.scvVec(taps.map(row))]);
  const rows = (sent.retval ? scValToNative(sent.retval) : []) as Array<{ client_seq: bigint; card: bigint; status: unknown; charged: bigint; discounted: boolean }>;
  return {
    hash: sent.hash,
    results: rows.map((r) => ({
      clientSeq: BigInt(r.client_seq),
      card: BigInt(r.card),
      status: statusCode(Array.isArray(r.status) ? { tag: String(r.status[0]) } : (r.status as never)),
      charged: BigInt(r.charged),
      discounted: r.discounted,
    })),
  };
}
