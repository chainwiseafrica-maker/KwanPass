import { useState } from "react";
import { Link } from "react-router-dom";
import { RouteScene } from "../scene";
import { Glyph } from "../ui";

const INTRO_KEY = "kwanpass-intro";

function introSeen(): boolean {
  try {
    return localStorage.getItem(INTRO_KEY) === "1";
  } catch {
    return false;
  }
}

export function LandingPage() {
  const [showIntro, setShowIntro] = useState(() => !introSeen());

  function dismiss() {
    try {
      localStorage.setItem(INTRO_KEY, "1");
    } catch {
      // The note can stay until the tab closes.
    }
    setShowIntro(false);
  }

  return (
    <main>
      <header className="topbar">
        <div className="brand">
          <span className="mark" aria-hidden="true">K</span>
          <span className="brand-name">
            <strong>KwanPass</strong>
            <span>Accra · KGHS</span>
          </span>
        </div>
      </header>
      {showIntro ? (
        <aside className="intro" aria-label="How the demo runs">
          <p>
            <strong>Pitch path.</strong> Ride, top up 50 KGHS, validate a bus then a train, drive the 3.2 km taxi, then open Operate.
          </p>
          <button className="button secondary" type="button" onClick={dismiss}>Got it</button>
        </aside>
      ) : null}
      <section className="hero-stage">
        <RouteScene />
        <div className="hero-copy">
          <p className="eyebrow">One card for the ride</p>
          <h1>Bus, train, and taxi on a single balance.</h1>
          <p className="lede">
            Accra riders still juggle cash and MoMo between the Aayalolo bus, the train, and a metered taxi. KwanPass is one KGHS card. The cap and the transfer discount are in the contract, and the driver is paid in the same transaction.
          </p>
          <Link className="button xl" to="/commuter">Ride</Link>
        </div>
      </section>
      <section className="facts" aria-label="Fares">
        <article className="fact"><Glyph kind="bus" /><span>Aayalolo bus</span><strong>5.00</strong><em>Flat fare</em></article>
        <article className="fact"><Glyph kind="train" /><span>Train</span><strong>8.00</strong><em>4.00 after a bus</em></article>
        <article className="fact"><Glyph kind="settle" /><span>Daily cap</span><strong>20.00</strong><em>Bus and train only</em></article>
        <article className="fact"><Glyph kind="taxi" /><span>Taxi</span><strong>Full fare</strong><em>Driver paid now</em></article>
      </section>
      <section className="steps" aria-label="How a ride settles">
        <article className="step">
          <em>01</em>
          <h2>Load the card</h2>
          <p>The phone has no wallet. A sandbox MoMo prompt credits KGHS only after a signed webhook.</p>
        </article>
        <article className="step">
          <em>02</em>
          <h2>Tap within the cap</h2>
          <p>Bus and train share 20 KGHS. The same card, inside the hour, rides the train at half fare.</p>
        </article>
        <article className="step">
          <em>03</em>
          <h2>Pay the driver</h2>
          <p>A taxi does not touch the cap. The driver&apos;s share is credited in that same transaction.</p>
        </article>
      </section>
      <nav className="stack role-grid" aria-label="Choose a role">
        <Link className="role" to="/commuter" data-testid="role-commuter">
          <strong>Ride</strong>
          <span>Card, balance, top-up, and trip history</span>
        </Link>
        <Link className="role gold" to="/validator" data-testid="role-validator">
          <strong>Validate</strong>
          <span>Scan a card and charge a bus or train fare</span>
        </Link>
        <Link className="role red" to="/driver" data-testid="role-driver">
          <strong>Drive</strong>
          <span>Meter a taxi, take the fare, withdraw</span>
        </Link>
        <Link className="role ink" to="/ops" data-testid="role-ops">
          <strong>Operate</strong>
          <span>Live fares, revenue, and network controls</span>
        </Link>
      </nav>
    </main>
  );
}
