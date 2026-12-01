import { Link } from "react-router-dom";
import { readDemoCard } from "../demo-card";
import { driverDone, loadOnboarding, riderDone } from "../onboarding";
import { CARD_TIERS, tierLabel } from "../pass";

const steps = [
  ["01", "Get a card", "A passkey on this phone. There is no seed phrase to write down."],
  ["02", "Add money", "Mobile money or a card. The money lands on your card."],
  ["03", "Tap to ride", "Bus, train, or taxi. Every charge has a receipt."],
] as const;

const jobs = [
  ["/validator", "Validate", "Charge a bus or a train tap."],
  ["/driver", "Drive", "Run the meter and charge the card."],
  ["/ops", "Operate", "See the day and stop a lost card."],
] as const;

export function LandingPage() {
  const state = loadOnboarding();
  const riderReady = riderDone(state) || Boolean(readDemoCard().trim());
  const driverReady = driverDone(state);
  return (
    <main id="content">
      <section className="hero-grid">
        <div className="hero-copy">
          <p className="eyebrow">Accra</p>
          <h1>One card for the bus, the train, and the taxi.</h1>
          <p className="lede">
            Add money once. Tap on the way. The fare, the daily cap, and who gets paid are decided on the network, not on this phone.
          </p>
        </div>
        <div className="tier-fan" aria-hidden="true">
          {CARD_TIERS.map((tier) => (
            <p key={tier} className={`tier-preview tier-${tier}`}>{tierLabel(tier)}</p>
          ))}
        </div>
      </section>

      <section className="band" aria-labelledby="paths-title">
        <div className="band-head">
          <h2 id="paths-title">Start here</h2>
          <p>Two paths. Each one tells you where you finish.</p>
        </div>
        <div className="path-grid">
          <article className="path-card">
            <h3>I&apos;m a rider</h3>
            <p>Get a card on this phone. The first time you add money, a short check asks for your number.</p>
            <p className="path-finish">You&apos;ll finish at your card, ready to tap.</p>
            <Link className="button xl" to={riderReady ? "/card" : "/start?role=rider"} data-testid="cta-rider">
              {riderReady ? "Open my card" : "Start as a rider"}
            </Link>
          </article>
          <article className="path-card">
            <h3>I&apos;m a driver</h3>
            <p>Set up the taxi, then the check before the meter starts.</p>
            <p className="path-finish">You&apos;ll finish at the meter.</p>
            <Link className="button secondary xl" to={driverReady ? "/driver" : "/start?role=driver"} data-testid="cta-driver">
              {driverReady ? "Open the meter" : "Start as a driver"}
            </Link>
          </article>
        </div>
      </section>

      <section className="band" aria-labelledby="staff-home">
        <div className="band-head">
          <h2 id="staff-home">Staff</h2>
          <p>Validate, drive, or operate. These stay on the page.</p>
        </div>
        <nav className="staff-list" aria-label="Staff jobs">
          {jobs.map(([to, title, copy]) => (
            <Link className="staff-job" key={to} to={to}>
              <strong>{title}</strong>
              <span>{copy}</span>
              <span className="staff-go">Open</span>
            </Link>
          ))}
        </nav>
      </section>

      <section className="band" aria-labelledby="how-title">
        <div className="band-head">
          <h2 id="how-title">How it works</h2>
          <p>Three steps. The phone presents the card. The network prices the ride.</p>
        </div>
        <ol className="how-steps">
          {steps.map(([index, title, copy]) => (
            <li className="how-step" key={index}>
              <em>{index}</em>
              <h3>{title}</h3>
              <p>{copy}</p>
            </li>
          ))}
        </ol>
        <p>The phone does not set the price. A receipt for every charge opens on Stellar Expert.</p>
      </section>
    </main>
  );
}
