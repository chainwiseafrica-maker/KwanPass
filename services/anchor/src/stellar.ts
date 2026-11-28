import { Asset, Horizon, Keypair, Memo, Operation, TransactionBuilder } from "@stellar/stellar-sdk";

export interface Payer {
  pay(input: { destination: string; amount: string; memo?: string; memoType?: string }): Promise<string>;
}

function memoOf(memo?: string, type?: string): Memo {
  if (!memo) return Memo.none();
  if (type === "id") return Memo.id(memo);
  if (type === "hash") return Memo.hash(Buffer.from(memo, "base64").toString("hex"));
  return Memo.text(memo);
}

/** Classic KGHS payment from the anchor's distribution account. */
export function horizonPayer(opts: { horizonUrl: string; networkPassphrase: string; distributionSecret: string; asset: Asset }): Payer {
  const server = new Horizon.Server(opts.horizonUrl);
  const kp = Keypair.fromSecret(opts.distributionSecret);
  return {
    async pay({ destination, amount, memo, memoType }) {
      const account = await server.loadAccount(kp.publicKey());
      const tx = new TransactionBuilder(account, { fee: "1000", networkPassphrase: opts.networkPassphrase })
        .addOperation(Operation.payment({ destination, asset: opts.asset, amount }))
        .addMemo(memoOf(memo, memoType))
        .setTimeout(60)
        .build();
      tx.sign(kp);
      const res = await server.submitTransaction(tx);
      return res.hash;
    },
  };
}
