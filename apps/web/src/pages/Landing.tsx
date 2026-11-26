import { Link } from "react-router-dom";

export function LandingPage() {
  return (
    <>
      <header className="topbar">
        <div className="brand">
          <strong>KwanPass</strong>
          <span>Accra · KGHS</span>
        </div>
      </header>
      <p className="eyebrow">One card for the ride</p>
      <h1>Bus, train, and taxi on a single balance.</h1>
      <p className="lede">
        Tap a custodial card. Bus and train share a daily cap and a transfer discount. A taxi fare is charged in full, and the driver is paid in the same transaction.
      </p>
      <nav className="stack role-grid" aria-label="Choose a role">
        <Link className="role" to="/commuter" data-testid="role-commuter">
          <strong>Ride</strong>
          <span>Card, balance, top-up, and trip history</span>
        </Link>
        <Link className="role" to="/validator" data-testid="role-validator">
          <strong>Validate</strong>
          <span>Scan a card and charge a bus or train fare</span>
        </Link>
        <Link className="role" to="/driver" data-testid="role-driver">
          <strong>Drive</strong>
          <span>Meter a taxi, take the fare, withdraw</span>
        </Link>
        <Link className="role" to="/ops" data-testid="role-ops">
          <strong>Operate</strong>
          <span>Live fares, revenue, and network controls</span>
        </Link>
      </nav>
    </>
  );
}
