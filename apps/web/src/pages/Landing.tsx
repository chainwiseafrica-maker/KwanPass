import { Link } from "react-router-dom";
import { readDemoCard } from "../demo-card";
import { driverDone, loadOnboarding, riderDone } from "../onboarding";
import { PassFace } from "../PassFace";
import { SHOWCASE } from "../pass";

const steps = [
  ["01", "Get a card", "A passkey on this phone. There is no seed phrase to write down."],
  ["02", "Add money", "Mobile money or a card. The money lands on your card."],
  ["03", "Tap to ride", "Bus, train, or taxi. Every charge has a receipt."],
] as const;

export function LandingPage() {
  const state = loadOnboarding();
  const riderReady = riderDone(state) || Boolean(readDemoCard().trim());
  const driverReady = driverDone(state);
  return (
    <main id="content">
      <section className="hero-grid">
        <div className="hero-copy">
          <p className="hero-brand">KwanPass</p>
          <p className="eyebrow">Accra transit, on Stellar</p>
          <h1>One card for the bus, the train, and the taxi.</h1>
          <p className="lede">
            Add money once. Tap on the way. The fare, the daily cap, and who gets paid are decided on the network, not on this phone.
          </p>
          <div className="hero-actions">
            <Link
              className="button xl"
              to={riderReady ? "/card" : "/start?role=rider"}
              data-testid="cta-rider"
            >
              {riderReady ? "Open my card" : "Get your card"}
            </Link>
          </div>
          <p className="work-line">
            <Link to={driverReady ? "/driver" : "/start?role=driver"} data-testid="cta-driver">
              {driverReady ? "Open the meter" : "Drive a taxi"}
            </Link>
            <span aria-hidden="true">·</span>
            <Link to="/validator">Charge bus or train</Link>
            <span aria-hidden="true">·</span>
            <Link to="/ops">Operate</Link>
          </p>
        </div>
        <div className="hero-product">
          <div className="pass-fan" aria-hidden="true">
            {SHOWCASE.map((card) => (
              <PassFace
                key={card.tier}
                tier={card.tier}
                name={card.name}
                balance={card.balance}
                last4={card.last4}
                className={card.tier === "platinum" ? "pass-fan-front" : `pass-fan-${card.tier}`}
              />
            ))}
          </div>
        </div>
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
