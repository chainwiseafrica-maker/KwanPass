import { Link } from "react-router-dom";

const jobs = [
  ["/validator", "Validate", "Charge a bus or a train tap on this phone."],
  ["/driver/meter", "Drive", "Run the meter and charge the card."],
  ["/ops", "Ops desk", "See the day, settle fares, and stop a lost card."],
] as const;

export function StaffPage() {
  return (
    <main id="content" className="staff-gate phone-column">
      <p className="eyebrow">Staff</p>
      <h1>Which job is this phone doing?</h1>
      <p className="lede">One job at a time. Riders never see this screen.</p>
      <nav className="staff-list" aria-label="Staff jobs">
        {jobs.map(([to, title, copy]) => (
          <Link className="staff-job" key={to} to={to}>
            <strong>{title}</strong>
            <span>{copy}</span>
            <span className="staff-go">Open</span>
          </Link>
        ))}
      </nav>
      <p className="hint"><Link to="/ops/system">System</Link> is for the person who changes fares.</p>
    </main>
  );
}
