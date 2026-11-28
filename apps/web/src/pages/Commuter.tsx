import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import {
  ECONOMICS,
  encodeCardPayload,
  loadHistory,
  parseCardId,
  readBalance,
  readCfg,
  readSpentToday,
  type HistoryEntry,
  type HistoryKind,
} from "@kwanpass/clients";
import { initiateTopUp, paymentStatus } from "../api";
import { apiPath } from "../endpoints";
import { DEMO_CARD_EVENT, readDemoCard, writeDemoCard } from "../demo-card";
import { ensureFreshCard } from "../fresh-session";
import { useClients } from "../useClients";
import { formatMoney, formatWhen } from "../display";
import { Modal, SheetFrame, WakeNotice, useWake } from "../feedback";
import { CountUp, useTilt } from "../motion";
import { CapMeter, Glyph } from "../ui";
import { Banner, Shell, TxDetail, TxLink } from "./Shell";
import { signal } from "../signal";

const amounts = ["20", "50", "100"];

export function CommuterPage() {
  const { clients, error: configError } = useClients();
  const [cardText, setCardText] = useState(readDemoCard);
  const [card, setCard] = useState(() => {
    try {
      return parseCardId(readDemoCard());
    } catch {
      return 1001n;
    }
  });
  const [balance, setBalance] = useState<bigint | null>(null);
  const [balanceError, setBalanceError] = useState<string | null>(null);
  const [spent, setSpent] = useState<bigint | null>(null);
  const [dailyCap, setDailyCap] = useState<bigint>(ECONOMICS.dailyCap);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [historyReady, setHistoryReady] = useState(false);
  const tiltRef = useTilt();
  const [pressed, setPressed] = useState(false);
  const [pulse, setPulse] = useState(0);
  const [celebrate, setCelebrate] = useState(false);
  const [creditedGhs, setCreditedGhs] = useState<string | null>(null);
  const [qr, setQr] = useState("");
  const [ghs, setGhs] = useState("50");
  const [demoCap, setDemoCap] = useState<string | null>(null);
  const [method, setMethod] = useState<"momo" | "card">("momo");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [bad, setBad] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<string | null>(null);
  const [paymentRef, setPaymentRef] = useState<string | null>(null);
  const [phase, setPhase] = useState<"idle" | "pending" | "confirmed">("idle");
  const [checkout, setCheckout] = useState<string | null>(null);
  const [sandbox, setSandbox] = useState(true);
  const [showQr, setShowQr] = useState(false);
  const [topUpSheet, setTopUpSheet] = useState(false);
  const [selected, setSelected] = useState<HistoryEntry | null>(null);
  const balanceSlow = useWake(balance === null && !balanceError);
  const paymentSlow = useWake(phase === "pending", 2000);

  const payload = useMemo(() => encodeCardPayload(card), [card]);

  useEffect(() => {
    QRCode.toDataURL(payload, { margin: 1, width: 336 }).then(setQr).catch(() => setQr(""));
  }, [payload]);

  useEffect(() => {
    let stop = false;
    fetch(apiPath("/api/health"))
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { demo?: boolean; maxTopUp?: string } | null) => {
        if (!stop && body?.demo && body.maxTopUp) setDemoCap(body.maxTopUp);
      })
      .catch(() => undefined);
    return () => {
      stop = true;
    };
  }, []);

  useEffect(() => {
    if (!clients) return;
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

  useEffect(() => {
    if (!clients) return;
    void ensureFreshCard(clients).catch(() => undefined);
  }, [clients]);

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

  useEffect(() => {
    if (!paymentRef || phase !== "pending") return;
    let stop = false;
    const tick = async () => {
      try {
        const status = await paymentStatus(paymentRef);
        if (stop || status.status === "pending" || status.status === "processing") return;
        if (status.status === "credited" && status.tx_hash) {
          setPhase("confirmed");
          signal("ok");
          setTopUpSheet(true);
          setCreditedGhs(ghs);
          setCelebrate(true);
          window.setTimeout(() => setCelebrate(false), 1700);
          setTxHash(status.tx_hash);
          setMessage(`Added GHS ${ghs}.`);
          if (clients) {
            setBalance(await readBalance(clients, card));
            setHistory(await loadHistory(clients, card));
          }
          return;
        }
        setPhase("idle");
        setBad("The payment was declined.");
      } catch {
        // The next poll retries while Testnet is still confirming.
      }
    };
    void tick();
    const timer = window.setInterval(() => void tick(), 2000);
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
  }, [paymentRef, phase, clients, card, ghs]);

  async function topUp() {
    setBusy(true);
    setBad(null);
    setMessage(null);
    setTxHash(null);
    try {
      const result = await initiateTopUp({ card: card.toString(), amount: ghs, method });
      setPaymentRef(result.payment_ref);
      setSandbox(result.sandbox);
      setCheckout(result.confirmation_url);
      setPhase("pending");
      setMessage(result.sandbox ? "Approve the payment to credit the card." : "Finish the deposit. The balance updates when it clears.");
    } catch (error) {
      setBad(error instanceof Error ? error.message : "Top up failed.");
    } finally {
      setBusy(false);
    }
  }

  const trips = history.filter((entry) => entry.kind !== "withdraw");

  return (
    <Shell
      role="Card"
      title="Your card"
      lede="Your balance, today's cap, and every trip on this card."
    >
      {configError ? <Banner kind="bad">{configError}</Banner> : null}
      <div className="ride-board">
        <div className="stack">
          <div className="tilt-clip">
          <div className="pass-stage" ref={tiltRef}>
          <button
            type="button"
            className={`pass tap-card${pressed ? " is-tapped is-flying" : ""}${celebrate ? " is-success" : ""}`}
            onClick={presentCard}
            aria-label={`Present KwanPass card ${card.toString()}`}
          >
            <span className="holo" aria-hidden="true" />
            <span className="pass-top">
              <span>KwanPass</span>
              <span className="chip" aria-hidden="true" />
            </span>
            <p className="eyebrow">Balance</p>
            <p className="balance" data-testid="balance" aria-busy={balance === null && !balanceError}>
              {balance === null && !balanceError ? <span className="skeleton balance-skel" /> : null}
              {balanceError ? <span className="balance-error">Unavailable</span> : null}
              {balance !== null ? <><CountUp value={balance} /> <small>GHS</small></> : null}
            </p>
            <p className="number">{card.toString()}</p>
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
                <img alt={`QR code for KwanPass card ${card.toString()}`} src={qr} />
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
              Add money with MoMo or card. The balance updates when the payment is confirmed.
              {demoCap ? ` Top-ups on this service stop at GHS ${demoCap}.` : ""}
            </p>
            <div className="segment" role="group" aria-label="Payment method">
              <button type="button" data-testid="method-momo" aria-pressed={method === "momo"} onClick={() => setMethod("momo")}>MoMo</button>
              <button type="button" data-testid="method-card" aria-pressed={method === "card"} onClick={() => setMethod("card")}>Card</button>
            </div>
            <div className="amounts" role="group" aria-label="Amount">
              {amounts.map((amount) => (
                <button key={amount} className="button secondary" type="button" aria-pressed={ghs === amount} onClick={() => setGhs(amount)}>
                  <span>{amount}</span>
                  <small>GHS</small>
                </button>
              ))}
            </div>
            <button className="button xl wide" type="button" data-testid="topup" disabled={busy || phase === "pending"} onClick={() => void topUp()}>
              {busy ? "Starting…" : phase === "pending" ? "Waiting for payment…" : `Add GHS ${ghs}`}
            </button>
            {phase === "pending" ? <WakeNotice show={paymentSlow} kind="payment" /> : null}
            {phase === "pending" && checkout && sandbox ? (
              <iframe className="sandbox-frame" title="Payment checkout" data-testid="sandbox-frame" src={checkout} />
            ) : null}
            {phase === "pending" && checkout && !sandbox ? (
              <a href={checkout} target="_blank" rel="noreferrer">Continue at the anchor</a>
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
                <h2 id="topup-title">Added GHS {creditedGhs ?? ghs}</h2>
                <p><span className="badge">Confirmed</span></p>
                <dl>
                  <dt>Amount</dt>
                  <dd>GHS {ghs}</dd>
                  <dt>Method</dt>
                  <dd>{method === "momo" ? "MoMo" : "Card"}</dd>
                  <dt>Card</dt>
                  <dd>{card.toString()}</dd>
                </dl>
                <TxLink hash={txHash} />
              </article>
            </SheetFrame>
          ) : null}
          {phase !== "confirmed" && message ? <Banner kind="ok">{message} {txHash ? <TxLink hash={txHash} /> : null}</Banner> : null}
          {bad ? <Banner kind="bad">{bad}</Banner> : null}
        </div>
      </div>
          <section className="panel stack trips-panel">
            <h2>Trips</h2>
            {!historyReady ? (
              <div aria-busy="true" aria-label="Loading trips">
                <div className="skeleton-line" />
                <div className="skeleton-line" />
              </div>
            ) : null}
            {historyReady && trips.length === 0 ? (
              <div className="empty">
                <p className="empty-title">No trips yet</p>
                <p className="hint">Add money, then show the card code on the bus, the train, or in a taxi. Each fare opens as a receipt.</p>
              </div>
            ) : null}
            <ul className="history trips" data-testid="history">
              {trips.map((entry) => (
                <li key={`${entry.txHash}-${entry.kind}`}>
                  <Glyph kind={glyphFor(entry.kind)} />
                  <button className="tx-open" type="button" onClick={() => setSelected(entry)}>
                    <span className="tx-title">{label(entry)}</span>
                    <span className="tx-meta">
                      {formatWhen(entry.at)}
                      {entry.discounted ? <span className="badge">Transfer discount</span> : null}
                    </span>
                  </button>
                  <strong>{entry.kind === "topup" ? "+" : "−"}{formatMoney(entry.amount)}</strong>
                  <TxLink hash={entry.txHash} />
                </li>
              ))}
            </ul>
            {selected ? (
              <Modal open onClose={() => setSelected(null)} labelledBy="trip-title">
                <TxDetail
                  id="trip-title"
                  title={label(selected)}
                  hash={selected.txHash}
                  rows={tripRows(selected)}
                />
              </Modal>
            ) : null}
          </section>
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

function glyphFor(kind: HistoryKind): "bus" | "train" | "taxi" | "topup" | "withdraw" {
  if (kind === "bus" || kind === "train" || kind === "taxi" || kind === "topup") return kind;
  return "withdraw";
}

function label(entry: HistoryEntry): string {
  if (entry.kind === "topup") return "Top up";
  if (entry.kind === "bus") return "Bus";
  if (entry.kind === "train") return "Train";
  if (entry.kind === "taxi") return "Taxi";
  return "Withdraw";
}

function tripRows(entry: HistoryEntry): Array<[string, string]> {
  const rows: Array<[string, string]> = [
    ["Amount", `${entry.kind === "topup" ? "+" : "−"}${formatMoney(entry.amount)}`],
    ["When", formatWhen(entry.at) || "Pending time"],
    ["Transfer discount", entry.discounted ? "Applied" : "None"],
  ];
  if (entry.card !== undefined) rows.push(["Card", entry.card.toString()]);
  if (entry.km !== undefined) rows.push(["Distance", `${entry.km} km`]);
  if (entry.metres !== undefined) rows.push(["Distance", `${(entry.metres / 1000).toFixed(2)} km`]);
  if (entry.waitSecs !== undefined) rows.push(["Waiting", `${entry.waitSecs}s`]);
  return rows;
}
