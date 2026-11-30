import { CreditCard, List, Wallet, type LucideIcon } from "lucide-react";
import { NavLink, Link } from "react-router-dom";
import type { ChromeKind } from "./chrome";

const riderTabs: ReadonlyArray<readonly [string, string, LucideIcon, boolean]> = [
  ["/card", "Card", CreditCard, true],
  ["/card/trips", "Trips", List, false],
  ["/wallet", "Wallet", Wallet, false],
];

const driverJobs: ReadonlyArray<readonly [string, string, boolean]> = [
  ["/driver", "Meter", true],
  ["/driver/payout", "Payout", false],
];

const operatorJobs: ReadonlyArray<readonly [string, string, boolean]> = [
  ["/ops", "Today", true],
  ["/ops/settlement", "Settlement", false],
  ["/ops/cards", "Cards", false],
  ["/ops/system", "System", false],
];

export function Brand({ to }: { to: string }) {
  return (
    <Link className="brand" to={to}>
      <span className="mark" aria-hidden="true">K</span>
      <span className="brand-name">
        <strong>KwanPass</strong>
        <span>Accra</span>
      </span>
    </Link>
  );
}

export function PublicHeader() {
  return (
    <header className="site-header">
      <Brand to="/" />
      <nav className="site-nav" aria-label="Public">
        <Link to="/fares">Fares</Link>
        <Link className="button" to="/start">Get your card</Link>
      </nav>
    </header>
  );
}

export function StaffHeader() {
  return (
    <header className="site-header">
      <Brand to="/staff" />
      <p className="env-pill">Testnet</p>
    </header>
  );
}

export function StaffFooter() {
  return (
    <footer className="site-footer">
      <div>
        <strong>KwanPass</strong>
        <p>Staff phones start here.</p>
      </div>
      <nav aria-label="Footer">
        <Link to="/">Home</Link>
      </nav>
      <div className="footer-meta">
        <p className="env-pill">Testnet</p>
      </div>
    </footer>
  );
}

export function PublicFooter() {
  return (
    <footer className="site-footer">
      <div>
        <strong>KwanPass</strong>
        <p>One card for buses, trains, and metered taxis in Accra.</p>
      </div>
      <nav aria-label="Footer">
        <Link to="/fares">Fares</Link>
        <Link to="/start">Get your card</Link>
        <Link to="/staff">Staff</Link>
      </nav>
      <div className="footer-meta">
        <p className="env-pill">Testnet</p>
      </div>
    </footer>
  );
}

export function RiderBar() {
  return (
    <nav className="tabbar" aria-label="Rider">
      {riderTabs.map(([to, label, Icon, end]) => (
        <NavLink key={to} to={to} end={end}>
          <Icon size={22} strokeWidth={1.9} aria-hidden="true" />
          <span>{label}</span>
        </NavLink>
      ))}
    </nav>
  );
}

function JobNav({ label, items }: { label: string; items: ReadonlyArray<readonly [string, string, boolean]> }) {
  return (
    <nav className="jobnav" aria-label={label}>
      {items.map(([to, name, end]) => (
        <NavLink key={to} to={to} end={end}>{name}</NavLink>
      ))}
    </nav>
  );
}

/** Product chrome sits after the page in the DOM so Skip lands on the task. */
export function ProductChrome({ kind }: { kind: ChromeKind }) {
  const home = kind === "rider" ? "/card" : "/staff";
  return (
    <>
      <header className="mobile-bar">
        <div className={kind === "rider" ? "mobile-bar-inner" : "mobile-bar-inner is-narrow"}>
          <Brand to={home} />
          {kind === "validator" || kind === "driver" ? <Link className="staff-back" to="/staff">Staff</Link> : null}
          {kind === "driver" ? <JobNav label="Driver" items={driverJobs} /> : null}
          {kind === "operator" ? <JobNav label="Operator" items={operatorJobs} /> : null}
        </div>
      </header>
      {kind === "rider" ? (
        <aside className="sidenav">
          <div className="sidenav-stick">
            <Brand to="/card" />
            <p className="sidenav-label">Menu</p>
            <RiderBar />
          </div>
        </aside>
      ) : null}
    </>
  );
}
