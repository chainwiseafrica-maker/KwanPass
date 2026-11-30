import { CreditCard, List, Wallet, type LucideIcon } from "lucide-react";
import { NavLink, Link, useLocation } from "react-router-dom";
import type { ChromeKind } from "./chrome";
import { loadOnboarding } from "./onboarding";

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

export function Brand() {
  return (
    <Link className="brand" to="/">
      <span className="mark" aria-hidden="true">K</span>
      <span className="brand-name">
        <strong>KwanPass</strong>
        <span>Accra</span>
      </span>
    </Link>
  );
}

export function PublicHeader() {
  const { pathname, search } = useLocation();
  const asked = new URLSearchParams(search).get("role");
  const driving = pathname === "/start" && (asked === "driver" || (asked !== "rider" && loadOnboarding().role === "driver"));
  const home = pathname === "/";
  const menuOpen = new URLSearchParams(search).get("menu") === "1";
  return (
    <header className="site-header">
      <Brand />
      <nav className="site-nav" aria-label="Public">
        {home ? (
          <Link
            to={menuOpen ? "/" : "/?menu=1"}
            replace
            data-testid="cta-menu"
            aria-expanded={menuOpen}
            aria-haspopup="dialog"
          >
            Menu
          </Link>
        ) : (
          <Link to="/?fares=1">Fares</Link>
        )}
        {home || driving ? null : (
          <Link to="/start?role=rider">Get your card</Link>
        )}
      </nav>
    </header>
  );
}

export function StaffHeader() {
  return (
    <header className="site-header">
      <Brand />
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
      <div className="footer-groups">
        <nav aria-label="Riders">
          <h2>Riders</h2>
          <Link to="/start?role=rider">I&apos;m a rider</Link>
          <Link to="/card">Your card</Link>
        </nav>
        <nav aria-label="More">
          <h2>More</h2>
          <Link to="/?menu=1">Menu</Link>
          <Link to="/">Home</Link>
        </nav>
      </div>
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
  return (
    <>
      <header className="mobile-bar">
        <div className={kind === "rider" ? "mobile-bar-inner" : "mobile-bar-inner is-narrow"}>
          <Brand />
          {kind === "validator" || kind === "driver" ? <Link className="staff-back" to="/staff">Staff</Link> : null}
          {kind === "driver" ? <JobNav label="Driver" items={driverJobs} /> : null}
          {kind === "operator" ? <JobNav label="Operator" items={operatorJobs} /> : null}
        </div>
      </header>
      {kind === "rider" ? (
        <aside className="sidenav">
          <div className="sidenav-stick">
            <Brand />
            <p className="sidenav-label">Menu</p>
            <RiderBar />
          </div>
        </aside>
      ) : null}
    </>
  );
}
