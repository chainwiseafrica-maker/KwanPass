import type { ReactNode } from "react";
import { Link } from "react-router-dom";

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
  return (
    <a data-testid="tx-hash" href={`https://stellar.expert/explorer/testnet/tx/${hash}`} target="_blank" rel="noreferrer">
      View on Stellar Expert
    </a>
  );
}
