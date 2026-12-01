import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  ECONOMICS,
  MAX_HISTORY_DAYS,
  TESTNET_PASSPHRASE,
  accumulateSample,
  explainError,
  presentationOf,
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
import { DEMO_CARD_EVENT, readDemoCard, writeDemoCard } from "../demo-card";
import { canGoOnline, driverOnlineMessage } from "../kyc";
import { loadOnboarding } from "../onboarding";
import { formatMoney } from "../display";
import { SheetFrame, useWake } from "../feedback";
import { useClients } from "../useClients";
import { walletSigner } from "../wallet";
import { useSignIn } from "../signin";
import { SignInPanel } from "./SignInPanel";
import { Banner, Shell, TxLink } from "./Shell";
import { taxiRequestUrl } from "../taxi-approval";
import { Scanner } from "./Scanner";
import { EarningsChart } from "./EarningsChart";
import { WithdrawSheet, type WithdrawDone } from "./WithdrawSheet";

const MAX_METRES = 200_000;
const MAX_WAIT_SECS = 7_200;

/** Typed distance or wait: a whole number from 0 to `max`. Decimals, negatives and text never reach the fare maths. */
export function wholeInput(raw: string, max: number): number {
  const value = Math.floor(Number(raw));
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.min(value, max);
}

export function DriverPage() {
  const payout = useLocation().pathname.endsWith("/payout");
  const { clients, error: configError } = useClients();
  const auth = useSignIn(clients, "driver");
  const address = auth.signer?.address ?? null;
  const viaPasskey = auth.signer?.kind === "passkey";
  const online = canGoOnline(address);
  const [approvalQr, setApprovalQr] = useState<string | null>(null);
  const [approvalLink, setApprovalLink] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [metres, setMetres] = useState(0);
  const [waitSecs, setWaitSecs] = useState(0);
  const [quote, setQuote] = useState<bigint | null>(null);
  const [cardText, setCardText] = useState(readDemoCard);
  const [presented, setPresented] = useState(false);
  const [pending, setPending] = useState<bigint | null>(null);
  const [withdrawn, setWithdrawn] = useState<bigint | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [bad, setBad] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<string | null>(null);
  const [payNote, setPayNote] = useState<{ ok: boolean; text: string; charged?: string; payout?: string; hash?: string } | null>(null);
  const [paySheet, setPaySheet] = useState(false);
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
  // A trip that never ran would charge only the base fare: make the driver start the meter or set the trip.
  const idleMeter = metres === 0 && waitSecs === 0;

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
      () => setBad("Location is off, so waiting time stays at zero. Set the distance under Meter controls."),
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
    const who = address;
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
  }, [clients, address, txHash]);

  useEffect(() => {
    const onCard = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail;
      if (detail) setCardText(detail);
    };
    window.addEventListener(DEMO_CARD_EVENT, onCard);
    return () => window.removeEventListener(DEMO_CARD_EVENT, onCard);
  }, []);

  function applyScan(value: string) {
    const found = presentationOf(value);
    if (!found) {
      setPresented(false);
      setBad("Scan the QR on the rider's phone. A typed number is not a trip.");
      return;
    }
    setCardText(found.card.toString());
    setPresented(true);
    setBad(null);
  }

  function presentTypedCard() {
    try {
      const card = parseCardId(cardText.trim());
      setCardText(card.toString());
      setPresented(true);
      setBad(null);
    } catch {
      setBad("Type the rider's card number, then Use this number.");
      setPresented(false);
    }
  }

  function presentBrowserCard() {
    const own = (() => {
      try {
        return localStorage.getItem("kwanpass.wallet.card") || readDemoCard();
      } catch {
        return "";
      }
    })();
    if (!own || own === "1001") {
      setBad("Create a card on Get your card first.");
      return;
    }
    setCardText(own);
    setPresented(true);
    setBad(null);
  }

  async function requestApproval() {
    if (!address || !presented) return;
    setBad(null);
    try {
      const url = taxiRequestUrl(window.location.origin, {driver:address, card:parseCardId(cardText).toString(), metres, waitSecs});
      const { toDataURL } = await import("qrcode");
      setApprovalQr(await toDataURL(url, {width:280, margin:2}));
      setApprovalLink(url);
    } catch(error) { setBad(explainError(error)); }
  }

  useEffect(() => { setApprovalQr(null); setApprovalLink(null); }, [address, cardText, metres, waitSecs]);

  async function pay() {
    setBusy(true);
    setBad(null);
    setMessage(null);
    setPayNote(null);
    try {
      if (!online) throw new Error("Check your Ghana Card and driver's licence before you take a fare.");
      if (!presented) throw new Error("Present the rider's card before charging. A typed number is not a trip.");
      const card = parseCardId(cardText);
      writeDemoCard(card.toString());
      if (clients && address) {
        const before = pending ?? 0n;
        const sent = viaPasskey
          ? await import("../passkey").then(({ payTripWithPasskey }) => payTripWithPasskey(clients, address, card, metres, waitSecs)).then((r) => ({ hash: r.hash, result: r.charged }))
          : await submitPayTrip(clients, walletSigner(address, TESTNET_PASSPHRASE), card, metres, waitSecs);
        const next = await readPending(clients, address);
        const credited = (next - before).toString();
        setPending(next);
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
        throw new Error("Sign in with your passkey before you collect a fare.");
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
    if (!clients || !address) throw new Error("Sign in with your passkey before you get paid.");
    if (!canGoOnline(address)) throw new Error("Check your Ghana Card and driver's licence before you get paid.");
    try {
      const sent = viaPasskey
        ? await import("../passkey").then(({ withdrawWithPasskey }) => withdrawWithPasskey(clients, address, amount)).then((r) => ({ hash: r.hash, result: r.amount }))
        : amount === "all"
          ? await submitWithdraw(clients, walletSigner(address, TESTNET_PASSPHRASE))
          : await submitWithdrawAmount(clients, walletSigner(address, TESTNET_PASSPHRASE), amount);
      const next = await readPending(clients, address);
      setPending(next);
      setTxHash(sent.hash);
      setMessage(`Withdrew ${formatMoney(sent.result)}.`);
      return { amount: sent.result, hash: sent.hash };
    } catch (error) {
      throw new Error(explainError(error, "settlement"), { cause: error });
    }
  }

  async function connectDriverWallet() {
    const signed = await auth.signInPasskey();
    if (!signed) throw new Error(auth.noPasskey ? "No passkey on this device yet. Create one in Driver sign-in." : "Sign-in did not finish.");
  }

  return (
    <Shell
      crumbs={false}
      role="Driver"
      title={payout ? "Payout" : "Taxi meter"}
      lede={payout ? "What you are owed, and how you get paid." : "The meter prices the trip. Ending it charges the card and pays you in the same transaction."}
    >
      {configError ? <Banner kind="bad">{configError}</Banner> : null}
      <DriverStanding account={address} />
      {!payout && !address ? (
        <SignInPanel auth={auth} title="Driver sign-in" who="driver" passkeyName="KwanPass driver" />
      ) : null}
      {!payout && address ? (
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
          {idleMeter ? <p className="hint">The meter is idle, so Charge is off. Start a trip, or type the metres under Meter controls.</p> : null}
          <p className="hint">The fare comes off the card in full. The daily cap is for bus and train only.</p>
          <label>
            Card number
            <input
              data-testid="pay-card"
              inputMode="numeric"
              value={cardText}
              onChange={(event) => { setCardText(event.target.value); setPresented(false); }}
              onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); presentTypedCard(); } }}
            />
          </label>
          <button className="button secondary wide" type="button" data-testid="present-typed-card" onClick={presentTypedCard}>
            Use this number
          </button>
          <Scanner onResult={applyScan} />
          <button className="button secondary wide" disabled={!presented || idleMeter || running || busy} onClick={() => void requestApproval()}>Request rider approval</button>
          <p className="hint">Stop the meter and scan the rider's card. Ask the rider to open the approval request on their own phone before you charge.</p>
          {approvalQr && approvalLink ? <section className="panel stack" aria-label="Rider approval request">
            <img src={approvalQr} width={280} height={280} alt="Scan on the rider's phone to review this driver and trip" />
            <a href={approvalLink} target="_blank" rel="noreferrer">Open rider approval</a>
            <label>Share this link<input readOnly value={approvalLink} onFocus={e => e.target.select()} /></label>
            <p>This request is not proof of approval. The network checks the rider's authorization when you charge.</p>
          </section> : null}
          <div className="action-bar">
            {!online ? (
              <Link className="button xl wide" to={`/verify/driver?next=/driver&account=${encodeURIComponent(address ?? "")}`} data-testid="verify-to-drive">Verify to go online</Link>
            ) : (
              <button className={`button xl wide${busy ? " is-sending" : ""}`} type="button" data-testid="pay" disabled={busy || idleMeter || !presented} onClick={pay}>
                {busy ? (chargingSlow ? "Sending the charge…" : viaPasskey ? "Confirm with your passkey…" : "Charge sent…") : `Charge ${formatMoney(quoted)}`}
              </button>
            )}
          </div>
          <button className="button secondary wide" type="button" onClick={presentBrowserCard}>Use the card on this phone</button>
          <Link className="button secondary wide" to="/driver/payout">Payout</Link>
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
              <button className="button secondary grow" type="button" onClick={() => { if (online) setRunning(true); }} disabled={running || !online}>Start</button>
              <button className="button secondary grow" type="button" onClick={() => setRunning(false)} disabled={!running}>Stop</button>
            </div>
            <div className="meter">
              <label>
                Metres
                <input inputMode="numeric" value={metres} onChange={(event) => { setRunning(false); const value = wholeInput(event.target.value, MAX_METRES); totals.current = { ...totals.current, distanceMetres: value }; setMetres(value); }} />
              </label>
              <label>
                Wait seconds
                <input inputMode="numeric" value={waitSecs} onChange={(event) => { setRunning(false); const value = wholeInput(event.target.value, MAX_WAIT_SECS); totals.current = { ...totals.current, waitSeconds: value }; setWaitSecs(value); }} />
              </label>
            </div>
          </details>
        </div>
      </div>
      ) : null}
      {payout ? (
        <div className="stack">
          <SignInPanel auth={auth} title={address ? "Driver" : "Driver sign-in"} who="driver" passkeyName="KwanPass driver" allowWallet />
          <section className="panel stack">
            <h2>Earnings</h2>
            {address ? <EarningsChart rows={earnings} /> : <p className="hint" data-testid="earnings-signed-out">Sign in to see what you earned in the last 7 days.</p>}
          </section>
          <section className="panel stack">
            <h2>Settlement</h2>
            <div className="meter">
              <div className="stat">
                <span className="hint">Pending</span>
                <strong data-testid="pending">{!address ? "—" : pending === null ? "…" : formatMoney(pending)}</strong>
              </div>
              <div className="stat">
                <span className="hint">Withdrawn, 7 days</span>
                <strong data-testid="withdrawn">{!address ? "—" : withdrawn === null ? "…" : formatMoney(withdrawn)}</strong>
              </div>
            </div>
            {address && !canGoOnline(address) ? (
              <Link className="button wide" to={`/verify/driver?next=/driver/payout&account=${encodeURIComponent(address)}`} data-testid="verify-to-withdraw">Verify to get paid</Link>
            ) : (
              <button className="button wide" type="button" data-testid="withdraw" disabled={busy || pending === null || !canGoOnline(address)} onClick={() => setWithdrawOpen(true)}>
                Withdraw
              </button>
            )}
            {withdrawOpen && pending !== null ? (
              <WithdrawSheet
                pending={pending}
                address={address}
                onConnect={connectDriverWallet}
                onWithdraw={withdrawTo}
                onClose={() => setWithdrawOpen(false)}
                partial={partialWithdraw}
                passkey={viaPasskey}
              />
            ) : null}
            <p className="hint" data-testid="withdraw-note">
              Get paid moves the balance you are owed. Turning that into cedis needs a licensed partner, which is not available on Testnet.
            </p>
          </section>
        </div>
      ) : null}
    </Shell>
  );
}

function DriverStanding({ account }: { account: string | null }) {
  const online = canGoOnline(account);
  const card = loadOnboarding().card;
  return (
    <div className="stack" data-testid="driver-standing" data-can-go-online={online ? "true" : "false"}>
      <p className={`driver-status${online ? " is-verified" : " is-waiting"}`} data-testid="driver-status" role="status">
        {driverOnlineMessage(account)}
      </p>
      <Link className="button secondary wide" to={card ? "/card" : "/start?intent=rider-card"} data-testid="use-rider-card">Use my rider card</Link>
      <Link className="button secondary wide" to="/start?change=1">Change role</Link>
    </div>
  );
}
