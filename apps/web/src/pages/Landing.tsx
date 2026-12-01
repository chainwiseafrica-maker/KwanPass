import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { explorerContract } from "@kwanpass/clients/network";
import { readDemoCard } from "../demo-card";
import { formatMoney } from "../display";
import { loadFareTable, publishedFares, type FareTable } from "../fare-table";
import { driverDone, loadOnboarding, riderDone } from "../onboarding";
import { PassFace } from "../PassFace";
import { SHOWCASE } from "../pass";
import { useClients } from "../useClients";
import { FaresOverlay } from "./Fares";
import { HomeMenuDrawer, type HomeMenuItem } from "./HomeMenu";
import { HowItWorksOverlay } from "./HowItWorks";

export function LandingPage() {
  const { clients } = useClients();
  const state = loadOnboarding();
  const riderReady = riderDone(state) || Boolean(readDemoCard().trim());
  const driverReady = driverDone(state);
  const startHref = riderReady ? "/card" : "/start?role=rider";
  const [search, setSearch] = useSearchParams();
  const navigate = useNavigate();
  const faresOpen = search.get("fares") === "1";
  const menuOpen = search.get("menu") === "1";
  const [howOpen, setHowOpen] = useState(false);
  const [fares, setFares] = useState<FareTable>(() => publishedFares());

  useEffect(() => {
    if (!clients) return;
    let stop = false;
    void loadFareTable(clients)
      .then((table) => { if (!stop) setFares(table); })
      .catch(() => undefined);
    return () => { stop = true; };
  }, [clients]);

  useEffect(() => {
    if (faresOpen || menuOpen) setHowOpen(false);
  }, [faresOpen, menuOpen]);

  function patchQuery(mutate: (next: URLSearchParams) => void) {
    const next = new URLSearchParams(search);
    mutate(next);
    setSearch(next, { replace: true });
    if ([...next.keys()].length === 0) navigate("/", { replace: true });
  }

  function closeFares() {
    patchQuery((next) => { next.delete("fares"); });
  }

  function closeMenu() {
    patchQuery((next) => { next.delete("menu"); });
  }

  function openFares() {
    patchQuery((next) => {
      next.delete("menu");
      next.set("fares", "1");
    });
  }

  // Jobs first (gate charge, then meter, then ops). Fares is reference reading, so it sits last.
  const menuItems: HomeMenuItem[] = [
    {
      key: "validator",
      to: "/validator",
      label: "Charge bus or train",
      copy: "Tap a card at the gate on this phone.",
      testId: "menu-validator",
    },
    {
      key: "driver",
      to: driverReady ? "/driver" : "/start?role=driver",
      label: driverReady ? "Open the meter" : "Drive a taxi",
      copy: driverReady ? "This phone is ready for the meter." : "Set up this phone as a taxi meter.",
      testId: "cta-driver",
    },
    {
      key: "ops",
      to: "/ops",
      label: "Ops desk",
      copy: "See the day, settle fares, and stop a lost card.",
      testId: "menu-ops",
    },
    {
      key: "fares",
      label: "Fares",
      copy: "What a bus, train, or taxi costs today.",
      onSelect: openFares,
      testId: "menu-fares",
    },
  ];

  return (
    <main id="content" className="landing-stage">
      <section className="hero-grid">
        <div className="hero-copy">
          <p className="eyebrow">Accra transit, on Stellar</p>
          <p className="hero-brand">KwanPass</p>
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
              >
                <span className="pass-example">Example</span>
              </PassFace>
            ))}
          </div>
        </div>
      </section>

      <section className="panel stack landing-below" data-testid="landing-fares" aria-labelledby="landing-fares-title">
        <h2 id="landing-fares-title">Fares and daily cap</h2>
        <p className="hint">Live from the Testnet fare table. KGHS is the Ghana cedi token (1 KGHS = GHS 1).</p>
        <table className="data-table">
          <tbody>
            <tr><th scope="row">Bus</th><td>{formatMoney(fares.bus)}</td></tr>
            <tr><th scope="row">Train</th><td>{formatMoney(fares.train)}</td></tr>
            <tr><th scope="row">Train after bus</th><td>{formatMoney(fares.trainAfterBus)}</td></tr>
            <tr><th scope="row">Daily cap</th><td>{formatMoney(fares.cap)}</td></tr>
          </tbody>
        </table>
      </section>

      <section className="panel stack landing-below" data-testid="landing-steps" aria-labelledby="landing-steps-title">
        <h2 id="landing-steps-title">Three steps</h2>
        <ol className="landing-steps">
          <li><strong>Get a card</strong> — create a passkey wallet and receive a card number.</li>
          <li><strong>Add money</strong> — top up with mobile money or a card (Paystack test mode).</li>
          <li><strong>Tap and go</strong> — bus, train, or taxi from the same balance.</li>
        </ol>
      </section>

      <section className="panel stack landing-below" data-testid="landing-stellar" aria-labelledby="landing-stellar-title">
        <h2 id="landing-stellar-title">Built on Stellar</h2>
        <p className="hint">The fare pool, taxi meter, and settlement split are contracts on Stellar Testnet.</p>
        {clients ? (
          <ul className="contract-list">
            <li><a href={explorerContract(clients.config.contracts.fareEngine)}>Fare engine</a></li>
            <li><a href={explorerContract(clients.config.contracts.taxiTariff)}>Taxi tariff</a></li>
            <li><a href={explorerContract(clients.config.contracts.settlement)}>Settlement</a></li>
          </ul>
        ) : (
          <p className="hint">Reading the network…</p>
        )}
      </section>

      <footer className="landing-footer" data-testid="landing-footer">
        <a href="mailto:support@kwanpass.app">support@kwanpass.app</a>
        <Link to="/terms">Terms</Link>
        <Link to="/privacy">Privacy</Link>
      </footer>

      <HowItWorksOverlay open={howOpen} onClose={() => setHowOpen(false)} startHref={startHref} />
      <HomeMenuDrawer open={menuOpen && !faresOpen} onClose={closeMenu} items={menuItems} />
      <FaresOverlay open={faresOpen} onClose={closeFares} />
    </main>
  );
}
