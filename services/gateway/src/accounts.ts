/**
 * Classic-account bootstrap for validator phones.
 *
 * A validator phone signs its tap_seq authorization with its own Stellar key. Soroban only accepts an
 * address-credential signature from an account that exists on the ledger (an unfunded key fails with
 * Error(Auth, InvalidAction)), so enrolment also creates that account. It needs only the base reserve:
 * the relay still pays every fee, so the phone never holds spendable XLM.
 */
import { BASE_FEE, Keypair, Operation, TransactionBuilder, rpc } from "@stellar/stellar-sdk";

export interface AccountBootstrap {
  exists(address: string): Promise<boolean>;
  /** Creates the account and resolves with the transaction hash once it is in a ledger. */
  create(address: string): Promise<string>;
}

export function rpcAccountBootstrap(opts: { rpcUrl: string; networkPassphrase: string; funderSecret: string; startingXlm?: string }): AccountBootstrap {
  const server = new rpc.Server(opts.rpcUrl, { allowHttp: opts.rpcUrl.startsWith("http://") });
  const funder = Keypair.fromSecret(opts.funderSecret);
  const startingXlm = opts.startingXlm ?? "2";
  // One createAccount at a time: they share the funder's sequence number.
  let chain: Promise<unknown> = Promise.resolve();
  return {
    async exists(address) {
      try {
        await server.getAccount(address);
        return true;
      } catch {
        return false;
      }
    },
    create(address) {
      const run = async (): Promise<string> => {
        if (await this.exists(address)) return "exists";
        const source = await server.getAccount(funder.publicKey());
        const tx = new TransactionBuilder(source, { fee: BASE_FEE, networkPassphrase: opts.networkPassphrase })
          .addOperation(Operation.createAccount({ destination: address, startingBalance: startingXlm }))
          .setTimeout(60)
          .build();
        tx.sign(funder);
        const sent = await server.sendTransaction(tx);
        if (sent.status === "ERROR") throw new Error("Could not create the device account.");
        for (let i = 0; i < 30; i += 1) {
          const got = await server.getTransaction(sent.hash);
          if (got.status === "SUCCESS") return sent.hash;
          if (got.status === "FAILED") throw new Error("Could not create the device account.");
          await new Promise((r) => setTimeout(r, 1000));
        }
        throw new Error("Creating the device account timed out.");
      };
      const next = chain.then(run, run);
      chain = next.catch(() => undefined);
      return next;
    },
  };
}
