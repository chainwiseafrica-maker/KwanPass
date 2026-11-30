import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { readDemoCard } from "../demo-card";
import { driverDone, loadOnboarding, riderDone } from "../onboarding";
import { PassFace } from "../PassFace";
import { SHOWCASE } from "../pass";
import { FaresOverlay } from "./Fares";
import { HowItWorksOverlay } from "./HowItWorks";

export function LandingPage() {
  const state = loadOnboarding();
  const riderReady = riderDone(state) || Boolean(readDemoCard().trim());
  const driverReady = driverDone(state);
  const startHref = riderReady ? "/card" : "/start?role=rider";
  const [search, setSearch] = useSearchParams();
  const navigate = useNavigate();
  const faresOpen = search.get("fares") === "1";
  const [howOpen, setHowOpen] = useState(false);

  useEffect(() => {
    if (faresOpen) setHowOpen(false);
  }, [faresOpen]);

  function closeFares() {
    const next = new URLSearchParams(search);
    next.delete("fares");
    setSearch(next, { replace: true });
    if ([...next.keys()].length === 0) navigate("/", { replace: true });
  }

  return (
    <main id="content" className="landing-stage">
      <section className="hero-grid">
        <div className="hero-copy">
          <p className="hero-brand">KwanPass</p>
          <p className="eyebrow">Accra transit, on Stellar</p>
          <h1>One card for the bus, the train, and the taxi.</h1>
          <p className="lede">
            Add money once. Tap on the way. The fare, the daily cap, and who gets paid are decided on the network, not on this phone.
          </p>
          <div className="hero-actions">
            <Link className="button xl" to={startHref} data-testid="cta-rider">
              {riderReady ? "Open my card" : "Get your card"}
            </Link>
            <button
              type="button"
              className="button secondary xl"
              data-testid="cta-how"
              onClick={() => setHowOpen(true)}
            >
              How it works
            </button>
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
      <HowItWorksOverlay open={howOpen} onClose={() => setHowOpen(false)} startHref={startHref} />
      <FaresOverlay open={faresOpen} onClose={closeFares} />
    </main>
  );
}
