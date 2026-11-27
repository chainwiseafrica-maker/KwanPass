import { useState } from "react";
import { Link } from "react-router-dom";
import { Glyph } from "../glyph";
import { TransitCollage } from "../photos";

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
    <main id="content">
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
            <strong>Testnet demo.</strong> Open a card, add 50 KGHS in the sandbox, tap a bus, then a train at half fare, then a 3.2 km taxi.
          </p>
          <button className="button secondary" type="button" onClick={dismiss}>Got it</button>
        </aside>
      ) : null}
      <section className="hero-stage">
        <TransitCollage />
        <div className="hero-copy">
          <p className="eyebrow">One card for the ride</p>
          <h1>Bus, train, and taxi on a single balance.</h1>
          <p className="lede">
            One KGHS balance for the Aayalolo bus, the train, and a metered taxi. Bus and train share 20 GHS a day, a bus-to-train transfer is half fare, and the driver is paid in the same trip.
          </p>
          <Link className="button xl" to="/commuter">Open your card</Link>
        </div>
      </section>
      <h2 className="section-title">Fares</h2>
      <section className="facts" aria-label="Fares">
        <article className="fact"><Glyph kind="bus" /><span>Aayalolo bus</span><strong>5.00</strong><em>Flat fare</em></article>
        <article className="fact"><Glyph kind="train" /><span>Train</span><strong>8.00</strong><em>4.00 after a bus</em></article>
        <article className="fact"><Glyph kind="settle" /><span>Daily cap</span><strong>20.00</strong><em>Bus and train only</em></article>
        <article className="fact"><Glyph kind="taxi" /><span>Taxi</span><strong>97.5%</strong><em>To the driver, now</em></article>
      </section>
      <h2 className="section-title">How a ride settles</h2>
      <section className="steps" aria-label="How a ride settles">
        <article className="step">
          <em>01</em>
          <h2>Load the card</h2>
          <p>The phone holds no wallet. A labelled sandbox payment credits KGHS after you approve it.</p>
        </article>
        <article className="step">
          <em>02</em>
          <h2>Tap within the cap</h2>
          <p>Bus and train share 20 KGHS. The same card, inside the hour, rides the train at half fare.</p>
        </article>
        <article className="step">
          <em>03</em>
          <h2>Pay the driver</h2>
          <p>A taxi leaves the cap untouched. The driver receives 97.5% in that same transaction.</p>
        </article>
      </section>
      <h2 className="section-title">Choose a role</h2>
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
      <footer className="photo-credit">
        Photos: Aayalolo bus and the Accra station train by NanaYawBotar,{" "}
        <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>.
        Yellow-corner taxi by Charlie,{" "}
        <a href="https://creativecommons.org/licenses/by/2.0/">CC BY 2.0</a>.
        Resized to WebP. Full credits are in CREDITS.md.
      </footer>
    </main>
  );
}
