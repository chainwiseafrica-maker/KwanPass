import { formatGhs } from "@kwanpass/clients";
import type { CashoutResult } from "../api";
import { TxLink } from "./Shell";

export function CashoutReceipt({ result }: { result: CashoutResult }) {
  return (
    <article className="receipt ok stack" data-testid="cashout-receipt">
      <p className="eyebrow">Sandbox receipt</p>
      <h2 id="cashout-title">Cash out to MoMo</h2>
      <p><span className="badge">SANDBOX / TEST</span></p>
      <p>Pending KGHS was withdrawn on Testnet. No real mobile-money transfer was sent.</p>
      <dl>
        <dt>Amount</dt>
        <dd data-testid="cashout-amount">{formatGhs(BigInt(result.amount))} KGHS</dd>
        <dt>Phone</dt>
        <dd>{result.phone}</dd>
        <dt>Payout reference</dt>
        <dd className="receipt-id" data-testid="payout-ref">{result.payout_ref}</dd>
        <dt>Network</dt>
        <dd>{result.receipt.network}</dd>
      </dl>
      <TxLink hash={result.tx_hash} />
    </article>
  );
}
