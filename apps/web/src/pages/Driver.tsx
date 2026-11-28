import { useEffect, useRef, useState } from "react";
import {
  ECONOMICS,
  MAX_HISTORY_DAYS,
  TESTNET_PASSPHRASE,
  accumulateSample,
  decodeCardPayload,
  explainError,
  driverEarningsByDay,
  loadActivity,
  parseCardId,
  quoteTaxiFare,
  readPending,
  readQuote,
  submitPayTrip,
  submitWithdraw,
  submitWithdrawAmount,
  settlementSupportsWithdrawAmount,
  wholeMetres,
  wholeSeconds,
  type DayEarnings,
  type MeterSample,
} from "@kwanpass/clients";
import { demoPayTrip, demoReady, requestCashout, type CashoutResult } from "../api";
import { DEMO_CARD_EVENT, readDemoCard, writeDemoCard } from "../demo-card";
import { formatMoney } from "../display";
import { SheetFrame, useWake } from "../feedback";
import { useClients } from "../useClients";
import { connectWallet, walletSigner } from "../wallet";
import { CashoutReceipt } from "./CashoutReceipt";
import { Banner, Shell, TxLink } from "./Shell";
import { Scanner } from "./Scanner";
import { EarningsChart } from "./EarningsChart";
import { WithdrawSheet, type WithdrawDone } from "./WithdrawSheet";

export function DriverPage() {
  const { clients, error: configError } = useClients();
  const [demo, setDemo] = useState(true);
  const [address, setAddress] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [metres, setMetres] = useState(0);
  const [waitSecs, setWaitSecs] = useState(0);
  const [quote, setQuote] = useState<bigint | null>(null);
  const [cardText, setCardText] = useState(readDemoCard);
  const [pending, setPending] = useState<bigint | null>(null);
  const [withdrawn, setWithdrawn] = useState<bigint | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [bad, setBad] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<string | null>(null);
  const [payout, setPayout] = useState<string | null>(null);
  const [phone, setPhone] = useState("0244123456");
  const [receipt, setReceipt] = useState<CashoutResult | null>(null);
  const [payNote, setPayNote] = useState<{ ok: boolean; text: string; charged?: string; payout?: string; hash?: string } | null>(null);
  const [paySheet, setPaySheet] = useState(false);
  const [cashSheet, setCashSheet] = useState(false);
  const [earnings, setEarnings] = useState<DayEarnings[] | null>(null);
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [partialWithdraw, setPartialWithdraw] = useState(true);
  useEffect(() => {
    if (!clients) return;
    let stop = false;
    void settlementSupportsWithdrawAmount(clients).then((ok) => {
      if (!stop) setPartialWithdraw(ok);
    });
    return () => {
      stop = true;
    };
  }, [clients]);
  const chargingSlow = useWake(busy, 1500);
  const totals = useRef({ distanceMetres: 0, waitSeconds: 0 });

  const mirror = quoteTaxiFare(ECONOMICS.taxi, metres, waitSecs);
  const quoted = quote ?? mirror;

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
      () => setBad("Location is off, so waiting time stays at zero. Set the distance below, or use a 3.2 km trip."),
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
    const who = demo ? clients.config.accounts.driver : address;
    if (who) {
      readPending(clients, who).then(setPending).catch(() => undefined);
      // One read of seven days feeds the chart and the withdrawn total.
      loadActivity(clients, Date.now(), MAX_HISTORY_DAYS)
        .then((events) => {
          setEarnings(driverEarningsByDay(events, who, Date.now()));
          setWithdrawn(
            events
              .filter((event) => event.name === "withdraw" && event.recipient === who)
              .reduce((sum, event) => sum + event.amount, 0n),
          );
        })
        .catch(() => setEarnings([]));
    }
  }, [clients, address, demo, txHash]);

  useEffect(() => {
    const onCard = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail;
      if (detail) setCardText(detail);
    };
    window.addEventListener(DEMO_CARD_EVENT, onCard);
    return () => window.removeEventListener(DEMO_CARD_EVENT, onCard);
  }, []);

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
    setPayNote(null);
    try {
      const card = parseCardId(cardText);
      writeDemoCard(card.toString());
      if (demo) {
        const ready = await demoReady();
        if (ready) throw new Error(ready);
        const result = await demoPayTrip(card.toString(), metres, waitSecs);
        setPayout(result.payout);
        setPending(BigInt(result.pending));
        setTxHash(result.txHash);
        setPayNote({
          ok: true,
          text: `Charged ${formatMoney(BigInt(result.charged))}. Driver credited ${formatMoney(BigInt(result.payout))}.`,
          charged: result.charged,
          payout: result.payout,
          hash: result.txHash,
        });
        setPaySheet(true);
      } else if (clients && address) {
        const signer = walletSigner(address, TESTNET_PASSPHRASE);
        const before = pending ?? 0n;
        const sent = await submitPayTrip(clients, signer, card, metres, waitSecs);
        const next = await readPending(clients, address);
        const credited = (next - before).toString();
        setPending(next);
        setPayout(credited);
        setTxHash(sent.hash);
        setPayNote({
          ok: true,
          text: `Charged ${formatMoney(sent.result)}. Driver credited ${formatMoney(next - before)}.`,
          charged: sent.result.toString(),
          payout: credited,
          hash: sent.hash,
        });
        setPaySheet(true);
      } else {
        throw new Error("Connect a wallet, or keep the hosted signer on.");
      }
    } catch (error) {
      setPayNote({ ok: false, text: explainError(error, "payment") });
      setPaySheet(true);
    } finally {
      setBusy(false);
    }
  }

  /** Real on-chain withdraw to the connected wallet. "all" calls withdraw; an amount calls withdraw_amount. */
  async function withdrawTo(amount: bigint | "all"): Promise<WithdrawDone> {
    if (!clients || !address) throw new Error("Connect the driver wallet first.");
    try {
      const signer = walletSigner(address, TESTNET_PASSPHRASE);
      const sent = amount === "all" ? await submitWithdraw(clients, signer) : await submitWithdrawAmount(clients, signer, amount);
      const next = await readPending(clients, address);
      setPending(next);
      setTxHash(sent.hash);
      setMessage(`Withdrew ${formatMoney(sent.result)}.`);
      return { amount: sent.result, hash: sent.hash };
    } catch (error) {
      throw new Error(explainError(error, "settlement"));
    }
  }

  async function connectDriverWallet() {
    const who = await connectWallet();
    setAddress(who);
    setDemo(false);
  }

  async function cashOut() {
    setBusy(true);
    setBad(null);
    setReceipt(null);
    try {
      const result = await requestCashout({ role: "driver", phone });
      setReceipt(result);
      setCashSheet(true);
      setTxHash(result.tx_hash);
      setPending(0n);
      setMessage(`Cashed out ${formatMoney(BigInt(result.amount))}.`);
    } catch (error) {
      setBad(explainError(error, "settlement"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell
      role="Driver"
      title="Taxi meter"
      lede="The meter prices the trip. Ending it charges the card and pays the driver in the same transaction."
    >
      {configError ? <Banner kind="bad">{configError}</Banner> : null}
      <div className="split-2 mode-taxi">
        <div className="stack">
          <section className={`lcd${running ? " is-running" : ""}`} aria-label="Taxi meter">
            <div className="lcd-top">
              <span className="hint">{running ? "Running" : "Idle"}</span>
              <span className={running ? "pulse-dot" : "meter-tick"} aria-hidden="true" />
            </div>
            <div className="lcd-grid">
              <div>
                <span className="hint">Distance</span>
                <strong data-testid="metres">{(metres / 1000).toFixed(2)} km</strong>
              </div>
              <div>
                <span className="hint">Waiting</span>
                <strong data-testid="wait">{Math.floor(waitSecs / 60)}m {waitSecs % 60}s</strong>
              </div>
            </div>
            <div>
              <p className="eyebrow">Fare</p>
              <p className="balance" data-testid="quote">{formatMoney(quoted)}</p>
              <p className="hint">{quote === null ? "Showing the on-device fare while the network answers." : "Live fare from the network."}</p>
            </div>
          </section>
          {metres === 0 && waitSecs === 0 ? <p className="hint">The meter is idle. Start a trip, or set a 3.2 km ride.</p> : null}
          <p className="hint">The fare comes off the card in full. The GHS 20 cap is for bus and train only.</p>
          <label>
            Card number
            <input data-testid="pay-card" inputMode="numeric" value={cardText} onChange={(event) => setCardText(event.target.value)} />
          </label>
          <div className="action-bar">
            <button className={`button xl wide${busy ? " is-sending" : ""}`} type="button" data-testid="pay" disabled={busy} onClick={pay}>
              {busy ? (chargingSlow ? "Waking the network…" : "Charge sent…") : `Charge ${formatMoney(quoted)}`}
            </button>
            <button className="button secondary wide" type="button" data-testid="simulate" onClick={simulate}>
              3.2 km · 4 min wait
            </button>
          </div>
          {busy && !payNote ? <p className="banner ok" role="status">Charge sent. Waiting for confirmation.</p> : null}
          {payNote ? (
            <SheetFrame open={paySheet} onClose={() => setPaySheet(false)} labelledBy="pay-result-title">
              <article className={`receipt ${payNote.ok ? "ok" : "bad"}`}>
                <div className={`stamp ${payNote.ok ? "ok" : "bad"}`} aria-hidden="true">
                  {payNote.ok ? (
                    <svg className="check-svg" viewBox="0 0 72 72">
                      <circle cx="36" cy="36" r="28" />
                      <path d="M22 37 l10 10 18-22" />
                    </svg>
                  ) : "!"}
                </div>
                <h2 id="pay-result-title">{payNote.ok ? "Trip charged" : "Trip not charged"}</h2>
                {payNote.ok && payNote.charged && payNote.payout ? (
                  <dl>
                    <dt>Fare</dt>
                    <dd>{formatMoney(BigInt(payNote.charged))}</dd>
                    <dt>Driver receives</dt>
                    <dd data-testid="payout">{formatMoney(BigInt(payNote.payout))}</dd>
                    <dt>Daily cap</dt>
                    <dd>Unchanged</dd>
                  </dl>
                ) : (
                  <p>{payNote.text}</p>
                )}
                {payNote.ok ? <p className="hint">The driver is paid in this trip. A taxi does not spend the bus and train cap.</p> : null}
                {payNote.hash ? <TxLink hash={payNote.hash} /> : null}
              </article>
            </SheetFrame>
          ) : null}
          {message ? <Banner kind="ok">{message}</Banner> : null}
          {bad ? <Banner kind="bad">{bad}</Banner> : null}
          {!payNote && txHash ? <TxLink hash={txHash} /> : null}
          <details className="fold">
            <summary>Meter controls</summary>
            <div className="row">
              <button className="button secondary grow" type="button" onClick={() => setRunning(true)} disabled={running}>Start</button>
              <button className="button secondary grow" type="button" onClick={() => setRunning(false)} disabled={!running}>Stop</button>
            </div>
            <div className="meter">
              <label>
                Metres
                <input inputMode="numeric" value={metres} onChange={(event) => { setRunning(false); const value = Number(event.target.value) || 0; totals.current = { ...totals.current, distanceMetres: value }; setMetres(value); }} />
              </label>
              <label>
                Wait seconds
                <input inputMode="numeric" value={waitSecs} onChange={(event) => { setRunning(false); const value = Number(event.target.value) || 0; totals.current = { ...totals.current, waitSeconds: value }; setWaitSecs(value); }} />
              </label>
            </div>
            <Scanner onResult={applyScan} />
          </details>
        </div>
        <div className="stack">
          <section className="panel stack">
            <h2>Earnings</h2>
            <EarningsChart rows={earnings} />
          </section>
          <section className="panel stack">
            <h2>Settlement</h2>
            <div className="meter">
              <div className="stat">
                <span className="hint">Pending</span>
                <strong data-testid="pending">{pending === null ? "…" : formatMoney(pending)}</strong>
              </div>
              <div className="stat">
                <span className="hint">Withdrawn, 7 days</span>
                <strong data-testid="withdrawn">{withdrawn === null ? "…" : formatMoney(withdrawn)}</strong>
              </div>
            </div>
            <button className="button wide" type="button" data-testid="withdraw" disabled={busy || pending === null} onClick={() => setWithdrawOpen(true)}>
              Withdraw
            </button>
            {withdrawOpen && pending !== null ? (
              <WithdrawSheet
                pending={pending}
                address={demo ? null : address}
                onConnect={connectDriverWallet}
                onWithdraw={withdrawTo}
                onClose={() => setWithdrawOpen(false)}
                partial={partialWithdraw}
              />
            ) : null}
            {demo ? (
              <p className="lock-note" data-testid="withdraw-locked">Cash out sends a balance to MoMo. On Stellar Testnet that payout is simulated, and it stays off this page.</p>
            ) : (
              <>
                <label>
                  MoMo number
                  <input data-testid="cashout-phone" inputMode="tel" value={phone} onChange={(event) => setPhone(event.target.value)} />
                </label>
                <button className="button xl wide" type="button" data-testid="momo" disabled={busy} onClick={() => void cashOut()}>
                  {busy ? "Submitting…" : "Cash out to MoMo"}
                </button>
                <p className="hint">Cash out sends the pending balance to MoMo. On Stellar Testnet the payout is simulated.</p>
              </>
            )}
            {receipt ? (
              <SheetFrame open={cashSheet} onClose={() => setCashSheet(false)} labelledBy="cashout-title">
                <CashoutReceipt result={receipt} />
              </SheetFrame>
            ) : null}
          </section>
          <details className="fold">
            <summary>Advanced</summary>
            <label className="check">
              <input type="checkbox" checked={demo} onChange={(event) => setDemo(event.target.checked)} />
              Sign trips on this device
            </label>
            <p className="hint">Leave this on to charge cards from this meter. Turn it off to use a connected wallet.</p>
            <button className="button secondary" type="button" onClick={() => connectWallet().then(setAddress).then(() => setDemo(false))}>
              {address ? `Wallet ${address.slice(0, 4)}…${address.slice(-4)}` : "Connect wallet"}
            </button>
          </details>
        </div>
      </div>
    </Shell>
  );
}
