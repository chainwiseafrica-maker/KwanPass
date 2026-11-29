import { Asset, Horizon, Keypair, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import type { Paystack } from "./paystack.js";

/** On-chain KGHS supply. mint increases it, burn decreases it, both by the exact amount. */
export interface Treasury {
  supply(): Promise<bigint>;
  mint(stroops: bigint, ref: string): Promise<string>;
  burn(stroops: bigint, ref: string): Promise<string>;
}

const STROOPS = 10_000_000n;

export const WITHDRAW_OFF =
  "KGHS is spent on fares. Mobile-money cash-out stays off until a Paystack test key and the issuer key are configured.";
export const WITHDRAW_ON =
  "Withdraw KGHS to mobile money through SEP-24. Paystack test mode does not move real cedis.";

/** Advertise SEP-24 withdraw only for a test Paystack key plus the KGHS issuer seed. */
export function cashOutReady(env: { PAYSTACK_SECRET_KEY?: string; ISSUER_SECRET?: string }): boolean {
  const pay = env.PAYSTACK_SECRET_KEY ?? "";
  const issuer = env.ISSUER_SECRET ?? "";
  return pay.startsWith("sk_test_") && /^S[A-Z2-7]{55}$/.test(issuer);
}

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

function stroopsToAmount(stroops: bigint): string {
  const whole = stroops / STROOPS;
  const frac = (stroops % STROOPS).toString().padStart(7, "0");
  return `${whole}.${frac}`;
}

/** Classic KGHS: paying the issuer burns, and the issuer paying out mints. */
export function horizonTreasury(opts: {
  horizonUrl: string;
  networkPassphrase: string;
  issuerSecret: string;
  distributionSecret: string;
  asset: Asset;
}): Treasury {
  const server = new Horizon.Server(opts.horizonUrl);
  const issuer = Keypair.fromSecret(opts.issuerSecret);
  const distribution = Keypair.fromSecret(opts.distributionSecret);
  async function pay(from: Keypair, to: string, stroops: bigint): Promise<string> {
    const account = await server.loadAccount(from.publicKey());
    const tx = new TransactionBuilder(account, { fee: "1000", networkPassphrase: opts.networkPassphrase })
      .addOperation(Operation.payment({ destination: to, asset: opts.asset, amount: stroopsToAmount(stroops) }))
      .setTimeout(120)
      .build();
    tx.sign(from);
    const sent = await server.submitTransaction(tx);
    return sent.hash;
  }
  return {
    async supply() {
      const account = await server.loadAccount(issuer.publicKey());
      const line = account.balances.find((balance) => {
        const row = balance as { asset_code?: string; asset_issuer?: string; balance?: string };
        return row.asset_code === opts.asset.code && row.asset_issuer === opts.asset.issuer;
      }) as { balance?: string } | undefined;
      if (!line?.balance) return 0n;
      return ghsToStroops(line.balance.replace("-", ""));
    },
    mint: (stroops) => pay(issuer, distribution.publicKey(), stroops),
    burn: (stroops) => pay(distribution, issuer.publicKey(), stroops),
  };
}
