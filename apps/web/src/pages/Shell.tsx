import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { explorerTx } from "@kwanpass/clients";

export function Shell({ role, children }: { role: string; children: ReactNode }) {
  return (
    <>
      <header className="topbar">
        <Link className="brand" to="/">
          <strong>KwanPass</strong>
          <span>Testnet · {role}</span>
        </Link>
      </header>
      {children}
    </>
  );
}

export function Banner({ kind, children }: { kind: "ok" | "bad"; children: ReactNode }) {
  return (
    <p className={`banner ${kind}`} role={kind === "bad" ? "alert" : "status"}>
      {children}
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
