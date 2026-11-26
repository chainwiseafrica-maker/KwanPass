import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import {
  ECONOMICS,
  encodeCardPayload,
  explorerTx,
  formatGhs,
  loadHistory,
  parseCardId,
  readBalance,
  readCfg,
  readSpentToday,
  type HistoryEntry,
  type HistoryKind,
} from "@kwanpass/clients";
import { demoBlock, initiateTopUp, paymentStatus } from "../api";
import { apiPath } from "../endpoints";
import { DEMO_CARD_EVENT, readDemoCard, writeDemoCard } from "../demo-card";
import { useClients } from "../useClients";
import { CountUp, useTilt } from "../motion";
import { CapMeter, Glyph } from "../ui";
import { Banner, Shell, TxLink } from "./Shell";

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

  function applyCard(value: string) {
    const parsed = parseCardId(value);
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
          setCelebrate(true);
          window.setTimeout(() => setCelebrate(false), 1700);
          setTxHash(status.tx_hash);
          setMessage(`Added ${ghs} KGHS.`);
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
      setMessage(result.sandbox ? "Approve the sandbox payment to credit the card." : "Finish the anchor deposit. The balance updates after the webhook.");
    } catch (error) {
      setBad(error instanceof Error ? error.message : "Top up failed.");
    } finally {
      setBusy(false);
    }
  }

  async function setBlocked(blocked: boolean) {
    setBusy(true);
    setBad(null);
    try {
      const result = await demoBlock(card.toString(), blocked);
      setTxHash(result.txHash);
      setMessage(blocked ? `Card ${card.toString()} is blocked.` : `Card ${card.toString()} is open again.`);
    } catch (error) {
      setBad(error instanceof Error ? error.message : "The card status did not change.");
    } finally {
      setBusy(false);
    }
  }

  const trips = history.filter((entry) => entry.kind !== "withdraw");

  return (
    <Shell role="Commuter">
      <h1>Your card</h1>
      <p className="lede">Custodial KGHS. No wallet on the phone — the card number is the account.</p>
      {configError ? <Banner kind="bad">{configError}</Banner> : null}
      <div className="split-2">
        <div className="stack">
          <label>
            Card number
            <input data-testid="card-input" inputMode="numeric" value={cardText} onChange={(event) => setCardText(event.target.value)} />
          </label>
          <button className="button secondary" type="button" data-testid="card-switch" onClick={switchCard}>Switch card</button>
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
              {balance === null && !balanceError ? <span className="skeleton" /> : null}
              {balanceError ? <span className="balance-error">{balanceError}</span> : null}
              {balance !== null ? <><CountUp value={balance} /> <small>KGHS</small></> : null}
            </p>
            <p className="number">{card.toString()}</p>
            <p className="hint">Tap the card to present it. Bus and train share a {formatGhs(dailyCap)} KGHS cap.</p>
            {qr ? (
              <div className="qr">
                <img alt={`QR code for KwanPass card ${card.toString()}`} src={qr} />
              </div>
            ) : (
              <div className="skeleton-line" aria-hidden="true" />
            )}
            <span key={pulse} className="ripple" aria-hidden="true" />
            <span className="burst" aria-hidden="true">{Array.from({ length: 12 }, (_, index) => <i key={index} />)}</span>
            <span className="pay-flash" aria-hidden="true">
              <svg className="check-svg" viewBox="0 0 72 72">
                <circle cx="36" cy="36" r="28" />
                <path d="M22 37 l10 10 18-22" />
              </svg>
            </span>
            <span className="ready-chip" aria-hidden="true">Ready to tap</span>
            <span className="success-veil" aria-hidden="true">+{ghs} KGHS credited</span>
            <span className="kente-mini" aria-hidden="true" />
          </button>
          </div>
          </div>
          <p className="visually-hidden" aria-live="polite">
            {celebrate ? `Added ${ghs} KGHS` : pressed ? "Card presented" : ""}
          </p>
          <CapMeter spent={spent} cap={dailyCap} />
        </div>
        <div className="stack">
          <section className="panel stack">
            <h2>Top up</h2>
            <p className="hint">
              MoMo or card. The sandbox is labelled TEST and credits KGHS only after a signed webhook.
              {demoCap ? ` Public demo top-ups are capped at ${demoCap} KGHS.` : ""}
            </p>
            <div className="segment" role="group" aria-label="Payment method">
              <button type="button" data-testid="method-momo" aria-pressed={method === "momo"} onClick={() => setMethod("momo")}>MoMo</button>
              <button type="button" data-testid="method-card" aria-pressed={method === "card"} onClick={() => setMethod("card")}>Card</button>
            </div>
            <div className="amounts" role="group" aria-label="Amount">
              {amounts.map((amount) => (
                <button key={amount} className="button secondary" type="button" aria-pressed={ghs === amount} onClick={() => setGhs(amount)}>
                  <span>{amount}</span>
                  <small>KGHS</small>
                </button>
              ))}
            </div>
            <button className="button xl wide" type="button" data-testid="topup" disabled={busy || phase === "pending"} onClick={() => void topUp()}>
              {busy ? "Starting…" : phase === "pending" ? "Waiting for payment…" : `Top up ${ghs} KGHS`}
            </button>
            {phase === "pending" && checkout && sandbox ? (
              <iframe className="sandbox-frame" title="Sandbox checkout" data-testid="sandbox-frame" src={checkout} />
            ) : null}
            {phase === "pending" && checkout && !sandbox ? (
              <a href={checkout} target="_blank" rel="noreferrer">Continue at the anchor</a>
            ) : null}
          </section>
          {message ? <Banner kind="ok">{message} {txHash ? <TxLink hash={txHash} /> : null}</Banner> : null}
          {bad ? <Banner kind="bad">{bad}</Banner> : null}
          <section className="panel stack">
            <h2>Trips</h2>
            {!historyReady ? (
              <div aria-busy="true" aria-label="Loading trips">
                <div className="skeleton-line" />
              </div>
            ) : null}
            {historyReady && trips.length === 0 ? (
              <div className="empty">
                <p>No trips on this card yet.</p>
                <p className="hint">Bus, train, and taxi fares will list here with a Stellar Expert link.</p>
              </div>
            ) : null}
            <ul className="history trips" data-testid="history">
              {trips.map((entry) => (
                <li key={`${entry.txHash}-${entry.kind}`}>
                  <Glyph kind={glyphFor(entry.kind)} />
                  <span>
                    {label(entry)}{" "}
                    {entry.discounted ? <span className="badge">Transfer discount</span> : null}
                  </span>
                  <strong>{entry.kind === "topup" ? "+" : "−"}{formatGhs(entry.amount)}</strong>
                  <a href={explorerTx(entry.txHash)} target="_blank" rel="noreferrer">{entry.txHash.slice(0, 8)}… on Stellar Expert</a>
                </li>
              ))}
            </ul>
          </section>
          <section className="panel stack">
            <h2>Lost card</h2>
            <p className="hint">Blocking is an admin action signed by the demo service.</p>
            <div className="row">
              <button className="button danger grow" type="button" data-testid="block" disabled={busy} onClick={() => setBlocked(true)}>Block</button>
              <button className="button secondary grow" type="button" data-testid="unblock" disabled={busy} onClick={() => setBlocked(false)}>Unblock</button>
            </div>
          </section>
        </div>
      </div>
    </Shell>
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
