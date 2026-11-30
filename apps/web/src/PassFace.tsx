import type { ReactNode } from "react";
import { maskCardNumber, tierLabel, type CardTier } from "./pass";

export function PassFace({
  tier,
  name,
  balance,
  last4,
  className = "",
  children,
}: {
  tier: CardTier;
  name: string;
  /** Formatted figure without the GHS suffix, or null while the ledger is still reading. */
  balance: string | null;
  last4: string;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <div className={`pass pass-face pass-${tier} ${className}`.trim()} data-tier={tier}>
      <span className="pass-sheen" aria-hidden="true" />
      <span className="pass-grain" aria-hidden="true" />
      <span className="pass-top">
        <span>KwanPass</span>
        <span className="pass-tier">{tierLabel(tier)}</span>
      </span>
      <span className="chip" aria-hidden="true" />
      <p className="pass-balance" data-testid="balance">
        {balance === null ? <span className="skeleton balance-skel" /> : <>{balance} <small>GHS</small></>}
      </p>
      <p className="pass-name">{name}</p>
      <p className="number">{maskCardNumber(last4)}</p>
      {children}
      <span className="kente-mini" aria-hidden="true" />
    </div>
  );
}
