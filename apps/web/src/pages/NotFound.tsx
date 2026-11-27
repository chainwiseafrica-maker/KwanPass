import { Link } from "react-router-dom";

export function NotFoundPage() {
  return (
    <main id="content" className="not-found">
      <p className="eyebrow">404</p>
      <h1>Page not found</h1>
      <p className="lede">That address is not part of KwanPass.</p>
      <div className="row">
        <Link className="button" to="/">Back to home</Link>
        <Link className="button secondary" to="/commuter">Open your card</Link>
      </div>
      <nav className="role-grid" aria-label="Continue">
        <Link className="role" to="/commuter"><strong>Ride</strong><span>Card, balance, and trips</span></Link>
        <Link className="role gold" to="/validator"><strong>Validate</strong><span>Charge a bus or train fare</span></Link>
        <Link className="role taxi" to="/driver"><strong>Drive</strong><span>Meter a taxi and cash out</span></Link>
        <Link className="role ink" to="/ops"><strong>Operate</strong><span>Today’s fares and settlement</span></Link>
      </nav>
    </main>
  );
}
