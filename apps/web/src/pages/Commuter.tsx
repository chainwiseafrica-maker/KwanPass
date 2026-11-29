import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import {
  ECONOMICS,
  MAX_HISTORY_DAYS,
  utcMidnightMs,
  encodeCardChallenge,
  loadHistory,
  parseCardId,
  readBalance,
  readCfg,
  readSpentToday,
  type HistoryEntry,
} from "@kwanpass/clients";
import { gatewayEnabled, startTopUp, topUpStatus } from "../gateway";
import { DEMO_CARD_EVENT, readDemoCard, writeDemoCard } from "../demo-card";
import { useClients } from "../useClients";
import { formatKghs, formatMoney, formatWhen } from "../display";
import { Modal, SheetFrame, WakeNotice, useWake } from "../feedback";
import { formatHero } from "../display";
import { CountUp, useTilt } from "../motion";
import { CapMeter, KghsNote } from "../ui";
import { Banner, Shell, TxDetail, TxLink } from "./Shell";
import { TripHistory, entryLabel } from "./TripHistory";
import { signal } from "../signal";
import { Link } from "react-router-dom";
import { onboarded } from "../onboarding";

const amounts = ["20", "50", "100"];

export function CommuterPage() {
  const { clients, error: configError } = useClients();
  const [cardText, setCardText] = useState(readDemoCard);
  const [card, setCard] = useState<bigint | null>(() => {
    try {
      const text = readDemoCard();
      return text ? parseCardId(text) : null;
    } catch {
      return null;
    }
  });
  const [nonce, setNonce] = useState("");
  const [balance, setBalance] = useState<bigint | null>(null);
  const [balanceError, setBalanceError] = useState<string | null>(null);
  const [spent, setSpent] = useState<bigint | null>(null);
  const [dailyCap, setDailyCap] = useState<bigint>(ECONOMICS.dailyCap);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [past, setPast] = useState<HistoryEntry[]>([]);
  const [historyReady, setHistoryReady] = useState(false);
  const [earlierLoading, setEarlierLoading] = useState(false);
  const tiltRef = useTilt();
  const [pressed, setPressed] = useState(false);
  const [pulse, setPulse] = useState(0);
  const [celebrate, setCelebrate] = useState(false);
  const [creditedGhs, setCreditedGhs] = useState<string | null>(null);
  const [qr, setQr] = useState("");
  const [ghs, setGhs] = useState("50");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [bad, setBad] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<string | null>(null);
  const [paymentRef, setPaymentRef] = useState<string | null>(null);
  const [phase, setPhase] = useState<"idle" | "pending" | "confirmed">("idle");
  const [checkout, setCheckout] = useState<string | null>(null);
  const [balanceBefore, setBalanceBefore] = useState<bigint | null>(null);
  const [showQr, setShowQr] = useState(false);
  const [topUpSheet, setTopUpSheet] = useState(false);
  const [selected, setSelected] = useState<HistoryEntry | null>(null);
  const balanceSlow = useWake(balance === null && !balanceError);
  const paymentSlow = useWake(phase === "pending", 2000);

  const payload = useMemo(() => (card !== null && nonce ? encodeCardChallenge(card, nonce) : ""), [card, nonce]);

  useEffect(() => {
    if (!showQr || card === null) return;
    const bytes = new Uint8Array(8);
    crypto.getRandomValues(bytes);
    setNonce(Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(""));
  }, [showQr, card]);

  useEffect(() => {
    if (!payload) {
      setQr("");
      return;
    }
    QRCode.toDataURL(payload, { margin: 1, width: 336 }).then(setQr).catch(() => setQr(""));
  }, [payload]);

  useEffect(() => {
    if (!clients || card === null) return;
    let cancelled = false;
    readCfg(clients).then((cfg) => { if (!cancelled) setDailyCap(cfg.daily_cap); }).catch(() => undefined);
    const refresh = () => {
      readBalance(clients, card)
        .then((value) => { if (!cancelled) { setBalance(value); setBalanceError(null); } })
        .catch(() => { if (!cancelled) setBalanceError("Balance is unavailable right now. The card number is still valid."); });
      readSpentToday(clients, card)
        .then((value) => { if (!cancelled) setSpent(value); })
        .catch(() => { if (!cancelled) setSpent(null); });
      loadHistory(clients, card)
        .then((entries) => { if (!cancelled) { setHistory(entries); setHistoryReady(true); } })
        .catch(() => { if (!cancelled) setHistoryReady(true); });
    };
    refresh();
    const timer = window.setInterval(refresh, 12000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [clients, card]);

  // Earlier days are read once per card, not on the 12 s poll. The poll keeps today fresh.
  useEffect(() => {
    if (!clients || card === null) return;
    let cancelled = false;
    setPast([]);
    setEarlierLoading(true);
    const midnight = utcMidnightMs(Date.now());
    // Wait for first paint to settle so the balance and today's trips are not competing with
    // a few dozen range reads on a slow phone.
    const start = () => {
      loadHistory(clients, card, Date.now(), MAX_HISTORY_DAYS)
        .then((entries) => { if (!cancelled) setPast(entries.filter((entry) => Date.parse(entry.at) < midnight)); })
        .catch(() => undefined)
        .finally(() => { if (!cancelled) setEarlierLoading(false); });
    };
    const timer = window.setTimeout(start, 1500);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [clients, card]);

  function applyCard(value: string) {    const parsed = parseCardId(value);
    setCardText(parsed.toString());
    setCard(parsed);
    setBad(null);
    setBalance(null);
    setSpent(null);
    setHistoryReady(false);
    writeDemoCard(parsed.toString());
  }

  function presentCard() {
    setPressed(true);
    setPulse((value) => value + 1);
    window.setTimeout(() => setPressed(false), 1200);
  }

  function switchCard() {
    try {
      applyCard(cardText);
    } catch (error) {
      setBad(error instanceof Error ? error.message : "Enter a card number.");
    }
  }

  useEffect(() => {
    const onCard = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail;
      if (!detail) return;
      try {
        const parsed = parseCardId(detail);
        setCardText(parsed.toString());
        setCard(parsed);
        setBalance(null);
        setSpent(null);
        setHistoryReady(false);
      } catch {
        // The drawer keeps the typed value until it is a card number.
      }
    };
    window.addEventListener(DEMO_CARD_EVENT, onCard);
    return () => window.removeEventListener(DEMO_CARD_EVENT, onCard);
  }, []);

  // SEP-24: the anchor pays KGHS to the pool, then the pool watcher credits this card with
  // top_up_ref. We wait for the anchor to complete, then for the on-chain balance to move.
  useEffect(() => {
    if (!paymentRef || phase !== "pending" || !clients || card === null) return;
    let stop = false;
    const tick = async () => {
      try {
        const status = await topUpStatus(clients, paymentRef);
        if (stop) return;
        if (status.status === "error" || status.status === "expired") {
          setPhase("idle");
          setBad(`The top-up ended with status ${status.status}.`);
          return;
        }
        if (status.status !== "completed") return;
        const now = await readBalance(clients, card);
        if (stop || (balanceBefore !== null && now <= balanceBefore)) return;
        setBalance(now);
        setPhase("confirmed");
        signal("ok");
        setTopUpSheet(true);
        setCreditedGhs(ghs);
        setCelebrate(true);
        window.setTimeout(() => setCelebrate(false), 1700);
        setTxHash(status.stellar_transaction_id ?? null);
        setMessage(`Added GHS ${ghs}.`);
        setHistory(await loadHistory(clients, card));
      } catch {
        // The next poll retries while the anchor and Testnet are still confirming.
      }
    };
    void tick();
    const timer = window.setInterval(() => void tick(), 3000);
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
  }, [paymentRef, phase, clients, card, ghs, balanceBefore]);

  async function topUp() {
    if (!clients || card === null) return;
    setBusy(true);
    setBad(null);
    setMessage(null);
    setTxHash(null);
    // Open the window inside the click so the browser allows it, then point it at the anchor.
    const popup = window.open("about:blank", "kwanpass-topup", "width=440,height=720");
    try {
      setBalanceBefore(await readBalance(clients, card));
      const result = await startTopUp(clients, card, `${Number(ghs).toFixed(2)}`);
      if (popup) popup.location.href = result.url;
      setPaymentRef(result.id);
      setCheckout(result.url);
      setPhase("pending");
      setMessage("Finish the payment in the KwanPass anchor window. The balance updates when it clears.");
    } catch (error) {
      popup?.close();
      setBad(error instanceof Error ? error.message : "Top up failed.");
    } finally {
      setBusy(false);
    }
  }

  const trips = useMemo(
    () => [...history, ...past].filter((entry) => entry.kind !== "withdraw").sort((a, b) => Date.parse(b.at) - Date.parse(a.at)),
    [history, past],
  );

  return (
    <Shell
      role="Card"
      title="Your card"
      lede="Your balance, today's cap, and every trip on this card."
    >
      {configError ? <Banner kind="bad">{configError}</Banner> : null}
      {!onboarded() ? (
        <aside className="start-callout" data-testid="start-callout" aria-label="Get your own card">
          <p><strong>New to KwanPass?</strong> Get your own card: a passkey wallet, a card linked to it, and a first top-up in about two minutes.</p>
          <Link className="button" to="/start">Get your card</Link>
        </aside>
      ) : null}
      <div className="ride-board">
        <div className="stack">
          <div className="tilt-clip">
          <div className="pass-stage" ref={tiltRef}>
          <button
            type="button"
            className={`pass tap-card${pressed ? " is-tapped is-flying" : ""}${celebrate ? " is-success" : ""}`}
            onClick={presentCard}
          >
            <span className="holo" aria-hidden="true" />
            <span className="pass-top">
              <span>KwanPass</span>
              <span className="chip" aria-hidden="true" />
            </span>
            <p className="eyebrow">Balance</p>
            <p className="balance" data-testid="balance" data-balance={balance !== null ? formatHero(balance) : undefined} aria-label={balance !== null ? `${formatHero(balance)} GHS` : undefined} aria-busy={balance === null && !balanceError}>
              {balance === null && !balanceError ? <span className="skeleton balance-skel" /> : null}
              {balanceError ? <span className="balance-error">Unavailable</span> : null}
              {balance !== null ? <><CountUp value={balance} /> <small>GHS</small></> : null}
            </p>
            <p className="number">{card === null ? "No card yet" : card.toString()}</p>
            <p className="hint">Tap to present. Bus and train share {formatMoney(dailyCap)} today.</p>
            <span key={pulse} className="ripple" aria-hidden="true" />
            <span className="burst" aria-hidden="true">{Array.from({ length: 12 }, (_, index) => <i key={index} />)}</span>
            <span className="pay-flash" aria-hidden="true">
              <svg className="check-svg" viewBox="0 0 72 72">
                <circle cx="36" cy="36" r="28" />
                <path d="M22 37 l10 10 18-22" />
              </svg>
            </span>
            <span className="ready-chip" aria-hidden="true">Ready to tap</span>
            {phase === "confirmed" && celebrate && creditedGhs && txHash ? (
              <span className="success-veil">+GHS {creditedGhs}</span>
            ) : null}
            <span className="kente-mini" aria-hidden="true" />
          </button>
          </div>
          </div>
          <p className="visually-hidden" aria-live="polite">
            {celebrate ? `Added GHS ${ghs}` : pressed ? "Card presented" : ""}
          </p>
          {balanceError ? <Banner kind="bad">{balanceError}</Banner> : null}
          {balance !== null && balance < ECONOMICS.busFare ? (
            <p className="banner bad low-balance" role="alert" data-testid="low-balance">
              <span className="toast-mark" aria-hidden="true">!</span>
              <span>Not enough for a bus fare ({formatMoney(ECONOMICS.busFare)}). <a href="#top-up">Top up to ride.</a></span>
            </p>
          ) : balance !== null && balance < ECONOMICS.trainFare * 2n ? (
            <p className="banner warn low-balance" role="status" data-testid="low-balance">
              <span className="toast-mark" aria-hidden="true">i</span>
              <span>Balance is low: about {(balance / ECONOMICS.busFare).toString()} bus {balance / ECONOMICS.busFare === 1n ? "ride" : "rides"} left. <a href="#top-up">Top up</a></span>
            </p>
          ) : null}
          {balance === null && !balanceError ? <WakeNotice show={balanceSlow} kind="balance" /> : null}
          <a className="button xl wide jump-topup" href="#top-up">Top up</a>
          <button className="button secondary wide show-code" type="button" aria-expanded={showQr} onClick={() => setShowQr((value) => !value)}>
            {showQr ? "Hide card code" : "Show card code"}
          </button>
          {showQr ? (
            qr ? (
              <div className="qr">
                <img alt={`QR code for KwanPass card ${card?.toString() ?? ""}`} src={qr} />
              </div>
            ) : (
              <div className="skeleton-line" aria-hidden="true" />
            )
          ) : null}
          <CapMeter spent={spent} cap={dailyCap} />
          <TransferCallout saved={trips.find((entry) => entry.discounted)?.amount ?? null} />
          <details className="fold switch-card" id="switch-card">
            <summary>Use another card</summary>
            <label>
              Card number
              <input data-testid="card-input" inputMode="numeric" value={cardText} onChange={(event) => setCardText(event.target.value)} />
            </label>
            <button className="button secondary" type="button" data-testid="card-switch" onClick={switchCard}>Use card</button>
          </details>
        </div>
        <div className="stack">
          <section className="panel stack topup-panel" id="top-up">
            <h2>Top up</h2>
            <p className="hint">
              Add money with MoMo or card through the KwanPass anchor (Stellar SEP-24). The balance updates when the payment is confirmed on-chain.
            </p>
            <div className="amounts" role="group" aria-label="Amount">
              {amounts.map((amount) => (
                <button key={amount} className="button secondary" type="button" aria-pressed={ghs === amount} onClick={() => setGhs(amount)}>
                  <span>{amount}</span>
                  <small>GHS</small>
                </button>
              ))}
            </div>
            <button className="button xl wide" type="button" data-testid="topup" disabled={busy || phase === "pending" || !gatewayEnabled(clients)} onClick={() => void topUp()}>
              {busy ? "Starting…" : phase === "pending" ? "Waiting for payment…" : `Add GHS ${ghs}`}
            </button>
            {phase === "pending" ? <WakeNotice show={paymentSlow} kind="payment" /> : null}
            {phase === "pending" && checkout ? (
              <a href={checkout} target="_blank" rel="noreferrer">Reopen the payment window</a>
            ) : null}
          </section>
          {phase === "confirmed" && txHash ? (
            <SheetFrame open={topUpSheet} onClose={() => setTopUpSheet(false)} labelledBy="topup-title">
              <article className="receipt ok">
                <div className="stamp ok" aria-hidden="true">
                  <svg className="check-svg" viewBox="0 0 72 72">
                    <circle cx="36" cy="36" r="28" />
                    <path d="M22 37 l10 10 18-22" />
                  </svg>
                </div>
                <h2 id="topup-title">Added KGHS {creditedGhs ?? ghs}</h2>
                <p><span className="badge">Confirmed</span></p>
                <dl>
                  <dt>You paid</dt>
                  <dd>GHS {ghs}</dd>
                  <dt>Added to card</dt>
                  <dd>KGHS {creditedGhs ?? ghs}</dd>
                  <dt>Method</dt>
                  <dd>KwanPass anchor (SEP-24)</dd>
                  <dt>Card</dt>
                  <dd>{card?.toString()}</dd>
                </dl>
                <KghsNote />
                <TxLink hash={txHash} />
              </article>
            </SheetFrame>
          ) : null}
          {phase !== "confirmed" && message ? <Banner kind="ok">{message} {txHash ? <TxLink hash={txHash} /> : null}</Banner> : null}
          {bad ? <Banner kind="bad">{bad}</Banner> : null}
        </div>
      </div>
          <TripHistory trips={trips} ready={historyReady} loadingEarlier={earlierLoading} onSelect={setSelected} />
          {selected ? (
            <Modal open onClose={() => setSelected(null)} labelledBy="trip-title">
              <TxDetail
                id="trip-title"
                title={entryLabel(selected)}
                hash={selected.txHash}
                rows={tripRows(selected)}
              />
            </Modal>
          ) : null}

    </Shell>
  );
}

export function TransferCallout({ saved }: { saved: bigint | null }) {
  return (
    <aside className="transfer-callout" data-testid="transfer-callout">
      <p className="eyebrow">Bus to train</p>
      <h2>Transfer discount applied by the contract</h2>
      <p>
        {saved !== null
          ? `The latest discounted train fare on this card was ${formatMoney(saved)}. The fare contract applied the discount because a bus tap was still inside the hour.`
          : "Tap a bus, then a train within the hour. The fare contract charges half the train fare. This phone does not calculate it."}
      </p>
      <p className="hint">Bus and train share a GHS 20 cap. A taxi is charged in full and does not use that cap.</p>
    </aside>
  );
}

function tripRows(entry: HistoryEntry): Array<[string, string]> {
  const rows: Array<[string, string]> = [
    ["Amount", `${entry.kind === "topup" ? "+" : "−"}${formatMoney(entry.amount)}`],
    ["On Stellar", `${entry.kind === "topup" ? "+" : "−"}${formatKghs(entry.amount)} (1 KGHS = GHS 1)`],
    ["When", formatWhen(entry.at) || "Pending time"],
    ["Transfer discount", entry.discounted ? "Applied" : "None"],
  ];
  if (entry.card !== undefined) rows.push(["Card", entry.card.toString()]);
  if (entry.km !== undefined) rows.push(["Distance", `${entry.km} km`]);
  if (entry.metres !== undefined) rows.push(["Distance", `${(entry.metres / 1000).toFixed(2)} km`]);
  if (entry.waitSecs !== undefined) rows.push(["Waiting", `${entry.waitSecs}s`]);
  return rows;
}
