import { Asset, Horizon, Keypair, Memo, Operation, TransactionBuilder } from "@stellar/stellar-sdk";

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
