import { describe, expect, it } from "vitest";
import { TAP_STATUS, submitTap, type AccountSigner, type KwanpassClients } from "./index.js";

/**
 * The wallet validator calls tap_seq. A second submit of the same client_seq
 * is a duplicate and charges nothing, including when the mode and distance differ.
 */
describe("submitTap", () => {
  it("uses tap_seq and a retry of the same sequence returns Duplicate and charges 0", async () => {
    const seen = new Set<string>();
    const calls: Array<{ method: string; clientSeq: bigint; card: bigint; mode: number }> = [];
    const clients = {
      fare: {
        tap: async () => {
          throw new Error("submitTap must not call the non-idempotent tap");
        },
        tap_seq: async (args: { validator: string; card: bigint; mode: number; km: number; client_seq: bigint }) => {
          calls.push({ method: "tap_seq", clientSeq: args.client_seq, card: args.card, mode: args.mode });
          const duplicate = seen.has(args.client_seq.toString());
          seen.add(args.client_seq.toString());
          const result = {
            client_seq: args.client_seq,
            card: args.card,
            status: duplicate ? TAP_STATUS.Duplicate : TAP_STATUS.Ok,
            charged: duplicate ? 0n : 50_000_000n,
            discounted: false,
          };
          return {
            needsNonInvokerSigningBy: () => [],
            signAndSend: async () => ({ result, sendTransactionResponse: { hash: duplicate ? "retry" : "first" } }),
          };
        },
      },
    } as unknown as KwanpassClients;
    const signer = { publicKey: "GVALIDATOR" } as AccountSigner;
    const first = await submitTap(clients, signer, 1001n, 1, 3, 7n);
    const again = await submitTap(clients, signer, 1001n, 2, 9, 7n);
    expect(calls).toEqual([
      { method: "tap_seq", clientSeq: 7n, card: 1001n, mode: 1 },
      { method: "tap_seq", clientSeq: 7n, card: 1001n, mode: 2 },
    ]);
    expect(first.result).toMatchObject({ status: TAP_STATUS.Ok, charged: 50_000_000n });
    expect(first.hash).toBe("first");
    expect(again.result).toMatchObject({ status: TAP_STATUS.Duplicate, charged: 0n, clientSeq: 7n });
    expect(again.hash).toBe("retry");
  });
});
