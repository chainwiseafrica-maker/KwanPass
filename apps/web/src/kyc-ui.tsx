import { Link } from "react-router-dom";
import { badgeLabel, limitSentence, type Customer } from "@kwanpass/clients";

/** Visible check state. The metal Gold / Silver / Platinum face is separate. */
export function KycStatus({ customer, checkTo }: { customer: Customer | null; checkTo?: string }) {
  const refused = customer?.status === "REJECTED";
  const checked = customer?.status === "ACCEPTED";
  const kind = refused ? "bad" : checked ? "ok" : "warn";
  return (
    <div className="kyc-status kyc-row" data-testid="kyc-status">
      <div>
        <p className={`kyc-badge ${kind}`}>{badgeLabel(customer)}</p>
        <p className="kyc-limits">{limitSentence(customer)}</p>
      </div>
      {!checked && checkTo ? <Link className="button secondary" to={checkTo}>Check now</Link> : null}
    </div>
  );
}
