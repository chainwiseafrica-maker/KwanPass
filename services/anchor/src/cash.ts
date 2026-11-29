import type { Paystack } from "./paystack.js";

/** On-chain KGHS supply. mint increases it, burn decreases it, both by the exact amount. */
export interface Treasury {
  supply(): Promise<bigint>;
  mint(stroops: bigint, ref: string): Promise<string>;
  burn(stroops: bigint, ref: string): Promise<string>;
}

const STROOPS = 10_000_000n;

export function ghsToStroops(amount: string): bigint {
  const [whole, frac = ""] = amount.split(".");
  return BigInt(whole) * STROOPS + BigInt((frac + "0000000").slice(0, 7));
}

/** Issue KGHS for a confirmed deposit. Supply must rise by exactly that amount. */
export async function mintForDeposit(treasury: Treasury, amountGhs: string, ref: string): Promise<{ hash: string; supply: bigint }> {
  const stroops = ghsToStroops(amountGhs);
  if (stroops <= 0n) throw new Error("Deposit amount must be positive.");
  const before = await treasury.supply();
  const hash = await treasury.mint(stroops, ref);
  const supply = await treasury.supply();
  if (supply !== before + stroops) throw new Error(`Mint did not match supply (${before} -> ${supply}, amount ${stroops}).`);
  return { hash, supply };
}

/**
 * Burn KGHS, then ask Paystack test mode to transfer the same cedis to mobile money.
 * The burn is refused if supply would not fall by the amount. Test transfers do not move real cedis.
 */
export async function withdrawToMomo(
  deps: { treasury: Treasury; paystack: Paystack },
  input: { amountGhs: string; phone: string; provider: "MTN" | "VOD" | "ATL"; reference: string; name?: string },
): Promise<{ burnHash: string; transferCode: string; supply: bigint }> {
  if (!/^0\d{9}$/.test(input.phone)) throw new Error("Enter a 10-digit MoMo number.");
  const stroops = ghsToStroops(input.amountGhs);
  if (stroops <= 0n) throw new Error("Withdraw amount must be positive.");
  const before = await treasuryOrThrow(deps.treasury);
  const burnHash = await deps.treasury.burn(stroops, input.reference);
  const supply = await deps.treasury.supply();
  if (supply !== before - stroops) throw new Error(`Burn did not match supply (${before} -> ${supply}, amount ${stroops}).`);
  const recipient = await deps.paystack.createMomoRecipient({
    name: input.name ?? "KwanPass rider",
    phone: input.phone,
    provider: input.provider,
  });
  if (!recipient.data?.recipient_code) throw new Error(recipient.message || "Paystack did not create a MoMo recipient.");
  const transfer = await deps.paystack.transfer({
    amount: Number(stroops / 100_000n),
    recipient: recipient.data.recipient_code,
    reference: input.reference,
    reason: `KwanPass withdraw ${input.reference}`,
  });
  if (!transfer.data?.transfer_code) throw new Error(transfer.message || "Paystack did not start the test transfer.");
  return { burnHash, transferCode: transfer.data.transfer_code, supply };
}

async function treasuryOrThrow(treasury: Treasury): Promise<bigint> {
  return treasury.supply();
}
