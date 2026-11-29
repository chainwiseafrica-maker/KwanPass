import { Link } from "react-router-dom";
import { Glyph } from "../glyph";

const fares = [
  ["bus", "Aayalolo bus", "5.00", "Flat fare"],
  ["train", "Train", "8.00", "4.00 after a bus"],
  ["settle", "Daily cap", "20.00", "Bus and train only"],
  ["taxi", "Taxi", "GHS 10.00", "then 3.00/km + 0.50/min"],
] as const;

const steps = [
  ["01", "Add money", "MoMo or card credits this card. The phone does not hold a wallet."],
  ["02", "Tap within the cap", "Bus and train share GHS 20 a day. The same card, within the hour, rides the train at half fare."],
  ["03", "Pay the driver", "A taxi leaves the cap untouched. The driver is paid in that same transaction."],
];

const security = [
  ["Fare rules stay on the network", "The daily cap and the transfer discount are applied by the fare contract. This phone does not invent the price."],
  ["Every charge can be opened", "A tap, a top-up, and a payout each leave a transaction you can read on Stellar Expert."],
  ["A lost card can be stopped", "The operator can block a card. A blocked card is refused before a fare is taken."],
  ["A quiet signal still works", "The validator can hold taps on the phone and send them together when the network returns."],
];

const questions = [
  ["What is KwanPass?", "One card for Aayalolo buses, trains, and metered taxis in Accra. You add money, then tap. The same balance pays every ride."],
  ["How does the daily cap work?", "Bus and train share GHS 20 a day. The ride that reaches the cap costs only what is left, and later bus and train taps that day are free. The meter on the card shows what is left."],
  ["When is the train half fare?", "Tap a bus, then a train within the hour, on the same card. The train fare drops from GHS 8.00 to GHS 4.00. The contract applies it."],
  ["Does a taxi use the cap?", "No. A taxi is charged in full and does not spend the bus and train cap. The fare starts at GHS 10.00, then GHS 3.00 per kilometre and GHS 0.50 per minute of waiting."],
  ["Who receives a fare?", "A bus or train fare is shared by the operator, the union, and the platform. A taxi pays the driver in that same transaction."],
  ["Where do I check a charge?", "Open the trip in your history. The receipt shows the amount, the time, any transfer discount, and a link to the transaction on Stellar Expert."],
  ["What if the bus has no signal?", "The validator stores the tap and syncs a batch when the connection returns. A repeated tap is not charged twice."],
  ["Is this a bank balance?", "KwanPass is running on Stellar Testnet. The balance moves when you add money or tap. It is not a deposit in a bank account."],
];

export function LandingPage() {
  return (
    <main id="content" className="site">
      <header className="site-header">
        <Link className="brand" to="/">
          <span className="mark" aria-hidden="true">K</span>
          <span className="brand-name">
            <strong>KwanPass</strong>
            <span>Accra</span>
          </span>
        </Link>
        <nav className="site-nav" aria-label="On this page">
          <a href="#how">How it works</a>
          <a href="#fares">Fares</a>
          <a href="#security">Security</a>
          <a href="#faq">FAQ</a>
        </nav>
        <Link className="button" to="/commuter">Open your card</Link>
      </header>

      <section className="hero-grid">
        <div className="hero-copy">
          <p className="eyebrow">One card for the ride</p>
          <h1>Bus, train, and taxi on a single balance.</h1>
          <p className="lede">
            One balance for the Aayalolo bus, the train, and a metered taxi. Bus and train share GHS 20 a day, a bus-to-train transfer is half fare, and the driver is paid in the same trip.
          </p>
          <div className="hero-actions">
            <Link className="button xl" to="/start" data-testid="cta-start">Get your card</Link>
            <Link className="button secondary xl" to="/commuter">Open the demo card</Link>
          </div>
          <ul className="trust-row">
            <li>GHS 20 daily cap</li>
            <li>Half fare on transfer</li>
            <li>Driver paid in the same trip</li>
          </ul>
        </div>
        <aside className="hero-product" aria-hidden="true">
          <div className="pass hero-pass">
            <span className="holo" />
            <span className="pass-top">
              <span>KwanPass</span>
              <span className="chip" />
            </span>
            <p className="eyebrow">Example balance</p>
            <p className="balance">42.50 <small>GHS</small></p>
            <p className="number">Sample card</p>
            <p className="hint">Bus and train share GHS 20.00 today</p>
            <span className="kente-mini" />
          </div>
          <ul className="hero-lines">
            <li><span>Aayalolo bus</span><strong>GHS 5.00</strong></li>
            <li><span>Train after a bus</span><strong>GHS 4.00</strong></li>
            <li><span>Cap left today</span><strong>GHS 11.00</strong></li>
          </ul>
        </aside>
      </section>

      <section id="fares" className="band">
        <div className="band-head">
          <h2>Fares</h2>
          <p>Flat bus and train fares, a shared daily cap, and a taxi that pays the driver at once.</p>
        </div>
        <div className="facts">
          {fares.map(([kind, label, figure, note]) => (
            <article className="fact" key={label}>
              <Glyph kind={kind} />
              <span>{label}</span>
              <strong>{figure}</strong>
              <em>{note}</em>
            </article>
          ))}
        </div>
      </section>

      <section id="how" className="band">
        <div className="band-head">
          <h2>How it works</h2>
          <p>Add money, tap for the bus or the train, and let a taxi fare settle in the same trip.</p>
        </div>
        <div className="steps">
          {steps.map(([index, title, copy]) => (
            <article className="step" key={index}>
              <em>{index}</em>
              <h3>{title}</h3>
              <p>{copy}</p>
            </article>
          ))}
        </div>
      </section>

      <section id="cap-story" className="band story">
        <article className="panel story-copy">
          <p className="eyebrow">Daily cap</p>
          <h2>GHS 20 for bus and train. Then it stops.</h2>
          <p>
            The cap is shared. A GHS 5.00 bus and a GHS 8.00 train both count. The ride that reaches GHS 20 costs only what is left. Later bus and train taps that day are free until 00:00 UTC.
          </p>
          <p>The card shows what is left, so a rider can see the day before they tap.</p>
        </article>
        <article className="panel story-copy">
          <p className="eyebrow">Transfer</p>
          <h2>Bus, then train, within the hour.</h2>
          <p>
            The train is GHS 8.00 on its own. After a bus tap on the same card, inside the hour, the fare is GHS 4.00. The discount is applied by the contract.
          </p>
          <p>A taxi is charged in full and does not use this cap.</p>
        </article>
      </section>

      <section id="security" className="band">
        <div className="band-head">
          <h2>Trust and security</h2>
          <p>The phone presents the card. The network decides the fare, the cap, and who is paid.</p>
        </div>
        <div className="secure-grid">
          {security.map(([title, copy]) => (
            <article className="panel" key={title}>
              <h3>{title}</h3>
              <p>{copy}</p>
            </article>
          ))}
        </div>
      </section>

      <section id="faq" className="band">
        <div className="band-head">
          <h2>Questions</h2>
          <p>The cap, the transfer, taxi pay, and what a receipt shows.</p>
        </div>
        <div className="faq-grid">
          {questions.map(([title, copy]) => (
            <details className="fold" key={title}>
              <summary><span>{title}</span></summary>
              <p>{copy}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="band" aria-labelledby="start-title">
        <div className="band-head">
          <h2 id="start-title">Get started</h2>
          <p>The same network, four places to work.</p>
        </div>
        <nav className="role-grid" aria-label="Choose a role">
          <Link className="role" to="/commuter" data-testid="role-commuter">
            <strong>Ride</strong>
            <span>Card, balance, top-up, and trip history</span>
          </Link>
          <Link className="role gold" to="/validator" data-testid="role-validator">
            <strong>Validate</strong>
            <span>Scan a card and charge a bus or train fare</span>
          </Link>
          <Link className="role taxi" to="/driver" data-testid="role-driver">
            <strong>Drive</strong>
            <span>Meter a taxi, take the fare, cash out</span>
          </Link>
          <Link className="role ink" to="/ops" data-testid="role-ops">
            <strong>Operate</strong>
            <span>Live fares, revenue, and network controls</span>
          </Link>
        </nav>
      </section>

      <footer className="site-footer">
        <div>
          <strong>KwanPass</strong>
          <p>One card for Aayalolo buses, trains, and metered taxis in Accra.</p>
        </div>
        <nav aria-label="Footer">
          <a href="#how">How it works</a>
          <a href="#fares">Fares</a>
          <a href="#security">Security</a>
          <a href="#faq">FAQ</a>
          <Link to="/commuter">Card</Link>
          <Link to="/validator">Validator</Link>
          <Link to="/driver">Driver</Link>
          <Link to="/ops">Operations</Link>
        </nav>
        <div className="footer-meta">
          <p className="testnet-flag">Running on Stellar Testnet</p>
          <p>© 2026 KwanPass</p>
        </div>
      </footer>
    </main>
  );
}
