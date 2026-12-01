import { Asset, Horizon, Keypair, Memo, Operation, TransactionBuilder, xdr } from "@stellar/stellar-sdk";

/** Horizon `extras.result_codes`, normalized. `operations` is empty for a transaction-level rejection. */
export interface ResultCodes {
  transaction: string;
  operations: string[];
}

export class PermanentPaymentError extends Error {
  readonly codes: ResultCodes;
  constructor(message: string, codes: ResultCodes) {
    super(message);
    this.name = "PermanentPaymentError";
    this.codes = codes;
  }
}

/** Pull `tx_failed` / `op_underfunded` off a Horizon 400. The SDK's message is only "400 Bad Request". */
export function horizonResultCodes(error: unknown): ResultCodes | null {
  const getter = (error as { getResultCodes?: () => { transaction?: string; operations?: string[] } }).getResultCodes;
  if (typeof getter === "function") {
    try {
      const codes = getter.call(error);
      if (codes?.transaction) return { transaction: codes.transaction, operations: codes.operations ?? [] };
    } catch {
      // A non-Horizon error can expose a throwing getter. Fall through to the body.
    }
  }
  const raw = (error as { response?: { data?: { extras?: { result_codes?: { transaction?: string; operations?: string[] } } } } }).response?.data?.extras
    ?.result_codes;
  if (!raw?.transaction) return null;
  return { transaction: raw.transaction, operations: raw.operations ?? [] };
}

/**
 * Decode a transaction `result_xdr` the way Horizon names the codes.
 * The live underfunded payment is `tx_failed` with operation `op_underfunded`.
 */
export function codesFromResultXdr(resultXdr: string): ResultCodes | null {
  let parsed: { result?: Record<string, unknown> };
  try {
    parsed = JSON.parse(JSON.stringify(xdr.TransactionResult.fromXDR(resultXdr, "base64"))) as { result?: Record<string, unknown> };
  } catch {
    return null;
  }
  const result = parsed.result;
  if (!result) return null;
  const transaction = Object.keys(result)[0];
  if (!transaction) return null;
  const operations: string[] = [];
  const body = result[transaction];
  if (Array.isArray(body)) {
    for (const op of body) {
      if (!op || typeof op !== "object") continue;
      const inner = (op as { op_inner?: Record<string, unknown> }).op_inner;
      if (!inner) continue;
      const kind = Object.keys(inner)[0];
      const code = kind ? inner[kind] : undefined;
      if (typeof code === "string") operations.push(code.startsWith("op_") ? code : `op_${code}`);
    }
  }
  return { transaction, operations };
}

const RETRYABLE_TX = new Set(["tx_bad_seq", "tx_too_late", "tx_too_early"]);

/**
 * A human sentence for a payment that will fail the same way if it is rebuilt.
 * `tx_bad_seq` and `tx_too_late` return null: those envelopes are rebuilt once.
 */
export function paymentFailureMessage(codes: ResultCodes | null, reference: string): string | null {
  if (!codes?.transaction || RETRYABLE_TX.has(codes.transaction)) return null;
  const op = codes.operations.join(",");
  const label = op ? `${codes.transaction}/${op}` : codes.transaction;
  const ref = ` Support reference ${reference}.`;
  if (codes.operations.includes("op_underfunded")) {
    return `The anchor's KGHS float is empty, so this top-up was not sent (${label}). Nothing else will be charged.${ref}`;
  }
  if (codes.operations.some((code) => code === "op_no_trust" || code === "op_not_authorized" || code === "op_src_not_authorized" || code === "op_no_issuer")) {
    return `The receiving account cannot hold KGHS (${label}). Nothing else will be charged.${ref}`;
  }
  if (codes.operations.includes("op_no_destination")) {
    return `The Stellar account for this top-up does not exist (${label}). Nothing else will be charged.${ref}`;
  }
  if (codes.transaction === "tx_insufficient_balance") {
    return `The anchor account cannot pay the Stellar fee (${label}). Nothing else will be charged.${ref}`;
  }
  if (codes.transaction === "tx_failed") {
    return `The Stellar payment was rejected (${label}). Nothing else will be charged.${ref}`;
  }
  return null;
}

export interface PreparedPayment {
  hash: string;
  xdr: string;
  /** Unix seconds. After this (plus ledger lag) the envelope can never be applied. */
  maxTime: number;
}

export type Lookup = "success" | "failed" | "notfound";

/** Horizon refused the envelope. The sequence is stale, or the time bound has passed. */
export class SubmitRejected extends Error {
  readonly code: "tx_bad_seq" | "tx_too_late";
  constructor(code: "tx_bad_seq" | "tx_too_late") {
    super(`Horizon rejected the envelope (${code}).`);
    this.name = "SubmitRejected";
    this.code = code;
  }
}

export function horizonResultCode(error: unknown): string | undefined {
  return (error as { response?: { data?: { extras?: { result_codes?: { transaction?: string } } } } }).response?.data?.extras?.result_codes?.transaction;
}

/** Surface tx_bad_seq and tx_too_late. Other errors stay as they are. */
export function raiseTerminalSubmit(error: unknown): void {
  const code = horizonResultCode(error);
  if (code === "tx_bad_seq" || code === "tx_too_late") throw new SubmitRejected(code);
}

/**
 * Exactly-once payment primitive. `prepare` freezes a signed envelope (fixed
 * sequence number and time bounds) whose hash the caller persists BEFORE
 * `submit`. If submit gets no reply, the caller can `lookup` the hash, or
 * resubmit the identical envelope: the same sequence number means the network
 * applies it at most once. Only after `maxTime` has passed without the hash
 * on-ledger is it safe to prepare a new envelope.
 */
export interface Payer {
  prepare(input: { destination: string; amount: string; memo?: string; memoType?: string }): Promise<PreparedPayment>;
  submit(xdr: string): Promise<void>;
  lookup(hash: string): Promise<Lookup>;
  /** Why a hash that is already on the ledger failed. Absent on test doubles that only return "failed". */
  failureCodes?(hash: string): Promise<ResultCodes | null>;
}

function memoOf(memo?: string, type?: string): Memo {
  if (!memo) return Memo.none();
  if (type === "id") return Memo.id(memo);
  if (type === "hash") return Memo.hash(Buffer.from(memo, "base64").toString("hex"));
  return Memo.text(memo);
}

/** Seconds a prepared envelope stays valid. */
export const PAYMENT_VALIDITY_SECONDS = 120;

interface HorizonLike {
  loadAccount(id: string): Promise<{ accountId(): string; sequenceNumber(): string }>;
  submitTransaction(tx: unknown): Promise<unknown>;
  transactions(): { transaction(hash: string): { call(): Promise<{ successful: boolean }> } };
}

/** Classic KGHS payment from the anchor's distribution account. */
export function horizonPayer(opts: { horizonUrl: string; networkPassphrase: string; distributionSecret: string; asset: Asset; server?: HorizonLike }): Payer {
  const server = (opts.server ?? new Horizon.Server(opts.horizonUrl)) as Horizon.Server;
  const kp = Keypair.fromSecret(opts.distributionSecret);
  let chain: Promise<unknown> = Promise.resolve();
  // One envelope at a time: sequence numbers come from the ledger, so two concurrent prepares would collide.
  const serial = <T>(fn: () => Promise<T>): Promise<T> => {
    const run = chain.then(fn, fn);
    chain = run.catch(() => undefined);
    return run;
  };
  return {
    prepare: ({ destination, amount, memo, memoType }) =>
      serial(async () => {
        const account = await server.loadAccount(kp.publicKey());
        const maxTime = Math.floor(Date.now() / 1000) + PAYMENT_VALIDITY_SECONDS;
        const tx = new TransactionBuilder(account, {
          fee: "1000",
          networkPassphrase: opts.networkPassphrase,
          timebounds: { minTime: 0, maxTime },
        })
          .addOperation(Operation.payment({ destination, asset: opts.asset, amount }))
          .addMemo(memoOf(memo, memoType))
          .build();
        tx.sign(kp);
        return { hash: Buffer.from(tx.hash()).toString("hex"), xdr: tx.toXDR(), maxTime };
      }),
    async submit(xdr) {
      const tx = TransactionBuilder.fromXDR(xdr, opts.networkPassphrase);
      try {
        await server.submitTransaction(tx);
      } catch (e) {
        // tx_bad_seq and tx_too_late mean this envelope cannot be included.
        // The caller looks the hash up and, when it is absent, builds a new one.
        raiseTerminalSubmit(e);
        throw e;
      }
    },
    async lookup(hash) {
      try {
        const tx = await server.transactions().transaction(hash).call();
        return tx.successful ? "success" : "failed";
      } catch (e) {
        if ((e as { response?: { status?: number } }).response?.status === 404) return "notfound";
        throw e;
      }
    },
    async failureCodes(hash) {
      try {
        const tx = await server.transactions().transaction(hash).call();
        const resultXdr = (tx as { result_xdr?: string }).result_xdr;
        if (!resultXdr || tx.successful) return null;
        return codesFromResultXdr(resultXdr);
      } catch {
        return null;
      }
    },
  };
}

export type Receivable = { ok: true } | { ok: false; reason: string };

/** Can this account hold the asset? Checked BEFORE the rider is charged, so a bad destination costs nothing. */
export function horizonReceivable(opts: { horizonUrl: string; asset: Asset }): (account: string) => Promise<Receivable> {
  const server = new Horizon.Server(opts.horizonUrl);
  return async (account) => {
    if (!/^G[A-Z2-7]{55}$/.test(account)) return { ok: false, reason: "The destination must be a Stellar G… account." };
    try {
      const loaded = await server.loadAccount(account);
      const line = loaded.balances.find(
        (b) => (b as { asset_code?: string; asset_issuer?: string }).asset_code === opts.asset.code && (b as { asset_issuer?: string }).asset_issuer === opts.asset.issuer,
      ) as { is_authorized?: boolean } | undefined;
      if (!line) return { ok: false, reason: `The destination account has no ${opts.asset.code} trustline yet.` };
      if (line.is_authorized === false) return { ok: false, reason: `The destination's ${opts.asset.code} trustline is not authorized.` };
      return { ok: true };
    } catch (e) {
      const status = (e as { response?: { status?: number } }).response?.status;
      if (status === 404) return { ok: false, reason: "The destination account does not exist on Stellar yet." };
      throw e;
    }
  };
}

const FLOAT_STROOPS = 10_000_000n;

/** Parse GHS/KGHS to stroops without pulling clients into the anchor. */
export function amountToStroops(amount: string): bigint {
  const [whole, frac = ""] = amount.split(".");
  return BigInt(whole || "0") * FLOAT_STROOPS + BigInt((frac + "0000000").slice(0, 7));
}

/** Rider-facing shortfall when the distribution float cannot cover the top-up. */
export function floatShortReason(haveStroops: bigint): string {
  if (haveStroops <= 0n) return "Testnet liquidity is empty — wait for a refill.";
  const whole = haveStroops / FLOAT_STROOPS;
  const frac = (haveStroops % FLOAT_STROOPS).toString().padStart(7, "0").slice(0, 2);
  return `Only GHS ${whole}.${frac} left in the Testnet float — try that or less, or wait for a refill.`;
}

/**
 * Does the distribution account hold enough KGHS for this top-up?
 * Checked BEFORE Paystack/MoMo capture so an empty float never takes the customer's money.
 */
export function horizonFloatReady(opts: {
  horizonUrl: string;
  asset: Asset;
  distributionAccount: string;
}): (amount: string) => Promise<Receivable> {
  const server = new Horizon.Server(opts.horizonUrl);
  const distribution = opts.distributionAccount;
  return async (amount) => {
    if (!/^G[A-Z2-7]{55}$/.test(distribution)) {
      return { ok: false, reason: floatShortReason(0n) };
    }
    const need = amountToStroops(amount);
    if (need <= 0n) return { ok: false, reason: "Enter an amount greater than zero." };
    try {
      const loaded = await server.loadAccount(distribution);
      const line = loaded.balances.find(
        (b) =>
          (b as { asset_code?: string; asset_issuer?: string }).asset_code === opts.asset.code &&
          (b as { asset_issuer?: string }).asset_issuer === opts.asset.issuer,
      ) as { balance?: string } | undefined;
      const have = amountToStroops(line?.balance ?? "0");
      if (have < need) {
        return { ok: false, reason: floatShortReason(have) };
      }
      return { ok: true };
    } catch (e) {
      const status = (e as { response?: { status?: number } }).response?.status;
      if (status === 404) {
        return { ok: false, reason: floatShortReason(0n) };
      }
      throw e;
    }
  };
}
