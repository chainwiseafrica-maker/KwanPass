import type { ReactNode } from "react";
import { Link, NavLink } from "react-router-dom";
import { explorerTx } from "@kwanpass/clients";

const roles = [
  ["/commuter", "Ride"],
  ["/validator", "Validate"],
  ["/driver", "Drive"],
  ["/ops", "Operate"],
] as const;

export function Shell({ role, children }: { role: string; children: ReactNode }) {
  return (
    <>
      <header className="topbar">
        <Link className="brand" to="/">
          <span className="mark" aria-hidden="true">K</span>
          <span className="brand-name">
            <strong>KwanPass</strong>
            <span>Testnet · {role}</span>
          </span>
        </Link>
      </header>
      <nav className="role-trail" aria-label="Roles">
        {roles.map(([to, label]) => (
          <NavLink key={to} to={to}>{label}</NavLink>
        ))}
      </nav>
      <main>{children}</main>
    </>
  );
}

export function Banner({ kind, children }: { kind: "ok" | "bad"; children: ReactNode }) {
  return (
    <p className={`banner toast ${kind}`} role={kind === "bad" ? "alert" : "status"}>
      <span className="toast-mark" aria-hidden="true">{kind === "ok" ? "✓" : "!"}</span>
      <span>{children}</span>
    </p>
  );
}

export function TxLink({ hash }: { hash: string }) {
  const short = hash.length > 16 ? `${hash.slice(0, 8)}…${hash.slice(-6)}` : hash;
  return (
    <a data-testid="tx-hash" href={explorerTx(hash)} target="_blank" rel="noreferrer">
      {short} on Stellar Expert
    </a>
  );
}
