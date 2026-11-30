import { badgeLabel, limitSentence, type Customer } from "@kwanpass/clients";

/** Visible check state. The metal Gold / Silver / Platinum face is separate. */
export function KycStatus({ customer }: { customer: Customer | null }) {
  const refused = customer?.status === "REJECTED";
  const checked = customer?.status === "ACCEPTED";
  const kind = refused ? "bad" : checked ? "ok" : "warn";
  return (
    <div className="kyc-status" data-testid="kyc-status">
      <p className={`kyc-badge ${kind}`}>{badgeLabel(customer)}</p>
      <p className="kyc-limits">{limitSentence(customer)}</p>
    </div>
  );
}
