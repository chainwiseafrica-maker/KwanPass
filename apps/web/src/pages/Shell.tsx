import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { explorerTx } from "@kwanpass/clients/network";

export function Shell({ role, title, lede, children }: { role: string; title: string; lede: string; children: ReactNode }) {
  return (
    <>
      <header className="topbar">
        <Link className="brand" to="/">
          <span className="mark" aria-hidden="true">K</span>
          <span className="brand-name">
            <strong>KwanPass</strong>
            <span>{role}</span>
          </span>
        </Link>
      </header>
      <main id="content">
        <h1>{title}</h1>
        <p className="lede">{lede}</p>
        {children}
      </main>
    </>
  );
}

export function Banner({ kind, children }: { kind: "ok" | "bad" | "warn"; children: ReactNode }) {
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
