import type { CashoutResult } from "../api";
import { formatMoney } from "../display";
import { TxLink } from "./Shell";

export function CashoutReceipt({ result }: { result: CashoutResult }) {
  return (
    <article className="receipt ok stack" data-testid="cashout-receipt">
      <p className="eyebrow">MoMo receipt</p>
      <h2 id="cashout-title">Cash out to MoMo</h2>
      <p><span className="badge">Stellar Testnet</span></p>
      <p>The pending balance was withdrawn on Stellar Testnet. No mobile-money transfer was sent.</p>
      <dl>
        <dt>Amount</dt>
        <dd data-testid="cashout-amount">{formatMoney(BigInt(result.amount))}</dd>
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
