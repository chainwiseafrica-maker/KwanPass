import type { ReactNode } from "react";
import { maskCardNumber, tierLabel, type CardTier } from "./pass";

export function PassFace({
  tier,
  name,
  balance,
  last4,
  className = "",
  frozen = false,
  children,
}: {
  tier: CardTier;
  name: string;
  /** Formatted figure without the GHS suffix, or null while the ledger is still reading. */
  balance: string | null;
  last4: string;
  className?: string;
  /** B2-7d: grey the face and show a lock when the card is frozen. */
  frozen?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className={`pass pass-face pass-${tier}${frozen ? " is-frozen" : ""} ${className}`.trim()} data-tier={tier} data-frozen={frozen || undefined}>
      <span className="pass-sheen" aria-hidden="true" />
      <span className="pass-grain" aria-hidden="true" />
      <span className="pass-top">
        <span>KwanPass</span>
        <span className="pass-tier">{tierLabel(tier)}</span>
      </span>
      <span className="chip" aria-hidden="true" />
      {frozen ? (
        <span className="pass-lock" aria-hidden="true" data-testid="pass-lock">
          <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="2">
            <rect x="5" y="11" width="14" height="10" rx="2" />
            <path d="M8 11V8a4 4 0 0 1 8 0v3" />
          </svg>
        </span>
      ) : null}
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
