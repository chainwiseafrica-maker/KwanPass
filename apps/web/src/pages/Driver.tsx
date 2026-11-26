import { useEffect, useRef, useState } from "react";
import {
  ECONOMICS,
  TESTNET_PASSPHRASE,
  accumulateSample,
  capRemaining,
  decodeCardPayload,
  explainError,
  formatGhs,
  loadHistory,
  parseCardId,
  quoteTaxiFare,
  readPending,
  readQuote,
  submitPayTrip,
  submitWithdraw,
  wholeMetres,
  wholeSeconds,
  withdrawnTotal,
  type MeterSample,
} from "@kwanpass/clients";
import { demoPayTrip, demoReady, demoWithdraw } from "../api";
import { useClients } from "../useClients";
import { connectWallet, walletSigner } from "../wallet";
import { Banner, Shell, TxLink } from "./Shell";
import { Scanner } from "./Scanner";

export function DriverPage() {
  const { clients, error: configError } = useClients();
  const [demo, setDemo] = useState(true);
  const [address, setAddress] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [metres, setMetres] = useState(0);
  const [waitSecs, setWaitSecs] = useState(0);
  const [quote, setQuote] = useState<bigint | null>(null);
  const [cardText, setCardText] = useState("1001");
  const [pending, setPending] = useState<bigint | null>(null);
  const [withdrawn, setWithdrawn] = useState<bigint | null>(null);
  const [capLeft, setCapLeft] = useState<bigint | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [bad, setBad] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<string | null>(null);
  const [payout, setPayout] = useState<string | null>(null);
  const [momoOpen, setMomoOpen] = useState(false);
  const [momoAmount, setMomoAmount] = useState<string | null>(null);
  const totals = useRef({ distanceMetres: 0, waitSeconds: 0 });

  const mirror = quoteTaxiFare(ECONOMICS.taxi, metres, waitSecs);
  const quoted = quote ?? mirror;
  const overCap = capLeft !== null && quoted > capLeft;

  useEffect(() => {
    if (!running) return;
    let last: MeterSample | null = null;
    const watch = navigator.geolocation.watchPosition(
      (position) => {
        const sample = {
          atMs: position.timestamp,
          lat: position.coords.latitude,
          lon: position.coords.longitude,
        };
        if (last) {
          totals.current = accumulateSample(last, sample, totals.current);
          setMetres(wholeMetres(totals.current.distanceMetres));
          setWaitSecs(wholeSeconds(totals.current.waitSeconds));
        }
        last = sample;
      },
      () => setBad("Location is unavailable. Use the indoor simulate button."),
      { enableHighAccuracy: true, maximumAge: 1000 },
    );
    return () => navigator.geolocation.clearWatch(watch);
  }, [running]);

  useEffect(() => {
    if (!clients) return;
    const timer = window.setTimeout(() => {
      readQuote(clients, metres, waitSecs).then(setQuote).catch(() => setQuote(null));
    }, 350);
    return () => window.clearTimeout(timer);
  }, [clients, metres, waitSecs]);

  useEffect(() => {
    if (!clients) return;
    let card: bigint | null = null;
    try { card = parseCardId(cardText); } catch { card = null; }
    const who = demo ? clients.config.accounts.driver : address;
    if (who) {
      readPending(clients, who).then(setPending).catch(() => undefined);
      loadHistory(clients).then((entries) => setWithdrawn(withdrawnTotal(entries, who))).catch(() => undefined);
    }
    if (card !== null) {
      loadHistory(clients, card).then((entries) => setCapLeft(capRemaining(entries))).catch(() => undefined);
    }
  }, [clients, address, demo, cardText, txHash]);

  function simulate() {
    setRunning(false);
    totals.current = { distanceMetres: 3200, waitSeconds: 240 };
    setMetres(3200);
    setWaitSecs(240);
  }

  function applyScan(value: string) {
    try {
      setCardText(decodeCardPayload(value).toString());
      setBad(null);
    } catch (error) {
      setBad(error instanceof Error ? error.message : "That QR is not a card.");
    }
  }

  async function pay() {
    setBusy(true);
    setBad(null);
    setMessage(null);
    try {
      const card = parseCardId(cardText);
      if (demo) {
        const ready = await demoReady();
        if (ready) throw new Error(ready);
        const result = await demoPayTrip(card.toString(), metres, waitSecs);
        setPayout(result.payout);
        setPending(BigInt(result.pending));
        setTxHash(result.txHash);
        setMessage(`Charged ${formatGhs(BigInt(result.charged))} KGHS. Driver credited ${formatGhs(BigInt(result.payout))} KGHS.`);
      } else if (clients && address) {
        const signer = walletSigner(address, TESTNET_PASSPHRASE);
        const before = pending ?? 0n;
        const sent = await submitPayTrip(clients, signer, card, metres, waitSecs);
        const next = await readPending(clients, address);
        setPending(next);
        setPayout((next - before).toString());
        setTxHash(sent.hash);
        setMessage(`Charged ${formatGhs(sent.result)} KGHS. Driver credited ${formatGhs(next - before)} KGHS.`);
      } else {
        throw new Error("Connect a wallet or turn demo mode on.");
      }
    } catch (error) {
      setBad(explainError(error, "payment"));
    } finally {
      setBusy(false);
    }
  }

  async function withdraw() {
    setBusy(true);
    setBad(null);
    try {
      if (demo) {
        const result = await demoWithdraw();
        setMomoAmount(result.amount);
        setPending(BigInt(result.pending));
        setTxHash(result.txHash);
        setMessage(`Withdrew ${formatGhs(BigInt(result.amount))} KGHS.`);
      } else if (clients && address) {
        const signer = walletSigner(address, TESTNET_PASSPHRASE);
        const sent = await submitWithdraw(clients, signer);
        setPending(0n);
        setMomoAmount(sent.result.toString());
        setTxHash(sent.hash);
        setMessage(`Withdrew ${formatGhs(sent.result)} KGHS.`);
      } else {
        throw new Error("Connect a wallet or turn demo mode on.");
      }
    } catch (error) {
      setBad(explainError(error, "settlement"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell role="Driver">
      <h1>Taxi meter</h1>
      <p className="lede">Distance from the phone, waiting under 5 km/h, then one card payment.</p>
      {configError ? <Banner kind="bad">{configError}</Banner> : null}
      <div className="stack">
        <label className="check">
          <input type="checkbox" checked={demo} onChange={(event) => setDemo(event.target.checked)} />
          Demo mode
        </label>
        <button className="button secondary" type="button" onClick={() => connectWallet().then(setAddress).then(() => setDemo(false))}>
          {address ? `Wallet ${address.slice(0, 4)}…${address.slice(-4)}` : "Connect wallet"}
        </button>
        <div className="meter">
          <div>
            <span className="hint">Distance</span>
            <strong data-testid="metres">{(metres / 1000).toFixed(2)} km</strong>
          </div>
          <div>
            <span className="hint">Waiting</span>
            <strong data-testid="wait">{Math.floor(waitSecs / 60)}m {waitSecs % 60}s</strong>
          </div>
        </div>
        <div className="row">
          <button className="button secondary grow" type="button" onClick={() => setRunning(true)} disabled={running}>Start</button>
          <button className="button secondary grow" type="button" onClick={() => setRunning(false)} disabled={!running}>Stop</button>
        </div>
        <button className="button secondary wide" type="button" data-testid="simulate" onClick={simulate}>
          Simulate 3.2 km / 4 min wait
        </button>
        <section className="panel">
          <p className="eyebrow">TaxiTariff quote</p>
          <p className="balance" data-testid="quote">{formatGhs(quoted)} <small>KGHS</small></p>
          <p className="hint">{quote === null ? "Showing the local fare mirror while Testnet answers." : "Live contract quote."}</p>
        </section>
        {overCap ? (
          <Banner kind="bad">
            This quote is above the daily cap still left on the card ({formatGhs(capLeft ?? 0n)} KGHS). A taxi fare is all or nothing. Shorten the trip to collect it.
          </Banner>
        ) : null}
        <label>
          Metres
          <input inputMode="numeric" value={metres} onChange={(event) => { setRunning(false); const value = Number(event.target.value) || 0; totals.current = { ...totals.current, distanceMetres: value }; setMetres(value); }} />
        </label>
        <label>
          Wait seconds
          <input inputMode="numeric" value={waitSecs} onChange={(event) => { setRunning(false); const value = Number(event.target.value) || 0; totals.current = { ...totals.current, waitSeconds: value }; setWaitSecs(value); }} />
        </label>
        <Scanner onResult={applyScan} />
        <label>
          Card number
          <input data-testid="pay-card" inputMode="numeric" value={cardText} onChange={(event) => setCardText(event.target.value)} />
        </label>
        <button className="button wide" type="button" data-testid="pay" disabled={busy} onClick={pay}>
          {busy ? "Submitting…" : "End trip and charge card"}
        </button>
        {message ? <Banner kind="ok">{message}</Banner> : null}
        {bad ? <Banner kind="bad">{bad}</Banner> : null}
        {txHash ? <TxLink hash={txHash} /> : null}
        {payout ? <p data-testid="payout">Instant payout {formatGhs(BigInt(payout))} KGHS</p> : null}
        <section className="panel stack">
          <h2>Settlement</h2>
          <div className="meter">
            <div className="stat">
              <span className="hint">Pending</span>
              <strong data-testid="pending">{pending === null ? "…" : formatGhs(pending)}</strong>
            </div>
            <div className="stat">
              <span className="hint">Withdrawn</span>
              <strong data-testid="withdrawn">{withdrawn === null ? "…" : formatGhs(withdrawn)}</strong>
            </div>
          </div>
          <button className="button wide" type="button" data-testid="withdraw" disabled={busy} onClick={withdraw}>Withdraw</button>
          <button className="button secondary wide" type="button" data-testid="momo" onClick={() => setMomoOpen(true)}>
            Cash out to MoMo (Mock)
          </button>
        </section>
      </div>
      {momoOpen ? (
        <div className="modal-back" role="presentation" onClick={() => setMomoOpen(false)}>
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="momo-title" data-testid="momo-modal" onClick={(event) => event.stopPropagation()}>
            <p className="eyebrow">Mock receipt</p>
            <h2 id="momo-title">Cash out to MoMo</h2>
            <p>This is a mock. No mobile-money transfer was sent.</p>
            <p><strong>{momoAmount ? `${formatGhs(BigInt(momoAmount))} KGHS` : "No withdrawal in this session yet."}</strong></p>
            <p className="hint">Reference MOCK-{cardText}-MOMO</p>
            <button className="button wide" type="button" onClick={() => setMomoOpen(false)}>Close</button>
          </div>
        </div>
      ) : null}
    </Shell>
  );
}
