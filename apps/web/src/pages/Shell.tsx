import { type ReactNode, useEffect } from "react";
import { Link } from "react-router-dom";
import { explorerTx } from "@kwanpass/clients/network";

export function Shell({
  role,
  title,
  lede,
  children,
  actions,
  crumbs,
  dense = false,
}: {
  role: string;
  title: string;
  lede: string;
  children: ReactNode;
  actions?: ReactNode;
  crumbs?: boolean;
  dense?: boolean;
}) {
  const showCrumbs = crumbs ?? !dense;
  useEffect(() => {
    document.title = `${title} · KwanPass`;
    return () => { document.title = "KwanPass"; };
  }, [title]);
  return (
    <main
      id="content"
      className={["surface", `surface-${role.toLowerCase()}`, "phone-column", dense ? "surface-dense" : ""]
        .filter(Boolean)
        .join(" ")}
    >
      <header className="page-head">
        {showCrumbs ? (
          <nav className="crumbs" aria-label="Breadcrumb">
            <ol>
              <li><Link to="/">Home</Link></li>
              <li aria-current="page">{role}</li>
            </ol>
          </nav>
        ) : null}
        <div className="page-title">
          <h1>{title}</h1>
          {actions ? <div className="page-actions">{actions}</div> : null}
        </div>
        <p className="lede">{lede}</p>
      </header>
      {children}
    </main>
  );
}

export function Banner({ kind, children }: { kind: "ok" | "bad" | "warn"; children: ReactNode }) {
  return (
    <p className={`banner toast ${kind}`} role={kind === "bad" ? "alert" : "status"}>
      <span className="toast-mark" aria-hidden="true">{kind === "ok" ? "✓" : kind === "warn" ? "i" : "!"}</span>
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

export function TxDetail({
  title,
  id,
  rows,
  hash,
}: {
  title: string;
  id: string;
  rows: Array<[string, string]>;
  hash?: string;
}) {
  return (
    <article className="receipt ok">
      <h2 id={id}>{title}</h2>
      <dl>
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {hash ? <TxLink hash={hash} /> : null}
    </article>
  );
}
