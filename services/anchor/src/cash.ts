import { createHash } from "node:crypto";
import { Asset, Horizon, Keypair, Memo, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import type { Paystack } from "./paystack.js";

/** On-chain KGHS supply. mint increases it, burn decreases it, both by the exact amount. */
export interface Treasury {
  supply(): Promise<bigint>;
  mint(stroops: bigint, ref: string): Promise<string>;
  burn(stroops: bigint, ref: string): Promise<string>;
}

/** Remembers a landed mint or burn so a retry of the same reference does not pay again. */
export interface PaymentLog {
  get(ref: string): string | undefined;
  put(ref: string, hash: string): void;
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

/**
 * Issue KGHS for a confirmed deposit.
 * `mint` confirms the distribution balance moved. The returned supply is the
 * Horizon asset total, which can lag a ledger, so a stale total is not a failure.
 */
export async function mintForDeposit(treasury: Treasury, amountGhs: string, ref: string): Promise<{ hash: string; supply: bigint }> {
  const stroops = ghsToStroops(amountGhs);
  if (stroops <= 0n) throw new Error("Deposit amount must be positive.");
  const hash = await treasury.mint(stroops, ref);
  return { hash, supply: await treasury.supply() };
}

/**
 * Burn KGHS, then ask Paystack test mode to transfer the same cedis to mobile money.
 * `burn` confirms the distribution balance fell and remembers the hash for this reference.
 * A retry uses that hash and does not burn again. Test transfers do not move real cedis.
 */
export async function withdrawToMomo(
  deps: { treasury: Treasury; paystack: Paystack },
  input: { amountGhs: string; phone: string; provider: "MTN" | "VOD" | "ATL"; reference: string; name?: string },
): Promise<{ burnHash: string; transferCode: string; supply: bigint }> {
  if (!/^0\d{9}$/.test(input.phone)) throw new Error("Enter a 10-digit MoMo number.");
  const stroops = ghsToStroops(input.amountGhs);
  if (stroops <= 0n) throw new Error("Withdraw amount must be positive.");
  const burnHash = await deps.treasury.burn(stroops, input.reference);
  const supply = await deps.treasury.supply();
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

function stroopsToAmount(stroops: bigint): string {
  const whole = stroops / STROOPS;
  const frac = (stroops % STROOPS).toString().padStart(7, "0");
  return `${whole}.${frac}`;
}

/**
 * Outstanding KGHS. Horizon's asset stat is the sum of classic balances, claimable
 * balances, liquidity pools, and contracts. The issuer account itself never lists
 * its own asset, so that account cannot be the source of this number.
 */
export function supplyFromAssetRecord(record: {
  balances?: { authorized?: string; authorized_to_maintain_liabilities?: string; unauthorized?: string };
  claimable_balances_amount?: string;
  liquidity_pools_amount?: string;
  contracts_amount?: string;
}): bigint {
  const balances = record.balances ?? {};
  return [balances.authorized, balances.authorized_to_maintain_liabilities, balances.unauthorized, record.claimable_balances_amount, record.liquidity_pools_amount, record.contracts_amount]
    .reduce((sum, part) => sum + ghsToStroops(part && part.length > 0 ? part : "0"), 0n);
}

function memoFor(ref: string): Buffer {
  return createHash("sha256").update(ref).digest();
}

/**
 * Classic KGHS: paying the issuer burns, and the issuer paying out mints.
 * A landed payment is stored against its reference before the balance check.
 * The same reference returns that hash and does not submit again.
 *
 * The distribution account's KGHS line is the check, not the /assets total.
 * Asset stats can lag a ledger and also move when someone else pays, so they
 * can reject a payment that already succeeded. The distribution balance moves
 * by this payment alone: the account's sequence admits one of our payments at a time.
 */
export function horizonTreasury(opts: {
  horizonUrl: string;
  networkPassphrase: string;
  issuerSecret: string;
  distributionSecret: string;
  asset: Asset;
  payments?: PaymentLog;
}): Treasury {
  const server = new Horizon.Server(opts.horizonUrl, { allowHttp: opts.horizonUrl.startsWith("http://") });
  const issuer = Keypair.fromSecret(opts.issuerSecret);
  const distribution = Keypair.fromSecret(opts.distributionSecret);
  const memory = new Map<string, string>();
  const log: PaymentLog = opts.payments ?? { get: (ref) => memory.get(ref), put: (ref, hash) => void memory.set(ref, hash) };

  async function supply() {
    const issuerAccount = opts.asset.getIssuer();
    if (!issuerAccount) throw new Error("KGHS supply needs a credit asset.");
    const page = await server.assets().forCode(opts.asset.getCode()).forIssuer(issuerAccount).call();
    const record = page.records.find((row) => row.asset_code === opts.asset.getCode() && row.asset_issuer === issuerAccount);
    if (!record) throw new Error(`Horizon has no asset stat for ${opts.asset.getCode()}:${issuerAccount}.`);
    return supplyFromAssetRecord(record);
  }

  async function kghsBalance(id: string): Promise<bigint> {
    const account = await server.loadAccount(id);
    const line = account.balances.find((balance) => {
      const row = balance as { asset_code?: string; asset_issuer?: string; balance?: string };
      return row.asset_code === opts.asset.getCode() && row.asset_issuer === opts.asset.getIssuer();
    }) as { balance?: string } | undefined;
    if (!line?.balance) throw new Error(`Account ${id} has no ${opts.asset.getCode()} trustline.`);
    return ghsToStroops(line.balance);
  }

  async function posted(ref: string): Promise<string | undefined> {
    const saved = log.get(ref);
    if (saved) return saved;
    const memo = memoFor(ref).toString("hex");
    const page = await server.transactions().forAccount(distribution.publicKey()).limit(50).order("desc").call();
    const found = page.records.find((tx) => tx.successful && tx.memo_type === "hash" && tx.memo === memo);
    if (!found?.hash) return undefined;
    log.put(ref, found.hash);
    return found.hash;
  }

  async function submit(from: Keypair, to: string, stroops: bigint, ref: string): Promise<string> {
    const account = await server.loadAccount(from.publicKey());
    const tx = new TransactionBuilder(account, { fee: "1000", networkPassphrase: opts.networkPassphrase })
      .addOperation(Operation.payment({ destination: to, asset: opts.asset, amount: stroopsToAmount(stroops) }))
      .addMemo(Memo.hash(memoFor(ref)))
      .setTimeout(120)
      .build();
    tx.sign(from);
    const sent = await server.submitTransaction(tx);
    log.put(ref, sent.hash);
    return sent.hash;
  }

  async function move(sign: 1n | -1n, from: Keypair, to: string, stroops: bigint, ref: string): Promise<string> {
    const known = await posted(ref);
    if (known) return known;
    const before = await kghsBalance(distribution.publicKey());
    const hash = await submit(from, to, stroops, ref);
    const after = await kghsBalance(distribution.publicKey());
    if (after !== before + sign * stroops) {
      throw new Error(`Payment ${hash} for ${ref} landed but the distribution balance went ${before} -> ${after}.`);
    }
    return hash;
  }

  return {
    supply,
    mint: (stroops, ref) => move(1n, issuer, distribution.publicKey(), stroops, ref),
    burn: (stroops, ref) => move(-1n, distribution, issuer.publicKey(), stroops, ref),
  };
}
