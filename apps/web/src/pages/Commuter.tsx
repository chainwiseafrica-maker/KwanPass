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
  type HistoryEntry,
} from "@kwanpass/clients";
import { demoBlock, initiateTopUp, paymentStatus } from "../api";
import { apiPath } from "../endpoints";
import { DEMO_CARD_EVENT, readDemoCard, writeDemoCard } from "../demo-card";
import { useClients } from "../useClients";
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
  const [history, setHistory] = useState<HistoryEntry[]>([]);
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
    const refresh = () => {
      readBalance(clients, card).then((value) => { if (!cancelled) setBalance(value); }).catch(() => undefined);
      loadHistory(clients, card).then((entries) => { if (!cancelled) setHistory(entries); }).catch(() => undefined);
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
    writeDemoCard(parsed.toString());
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

  return (
    <Shell role="Commuter">
      <h1>Your card</h1>
      <p className="lede">Custodial KGHS. No wallet on the phone — the card number is the account.</p>
      {configError ? <Banner kind="bad">{configError}</Banner> : null}
      <div className="stack">
        <label>
          Card number
          <input data-testid="card-input" inputMode="numeric" value={cardText} onChange={(event) => setCardText(event.target.value)} />
        </label>
        <button className="button secondary" type="button" data-testid="card-switch" onClick={switchCard}>Switch card</button>
        <article className="pass">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <span>KwanPass</span>
            <span className="chip" aria-hidden="true" />
          </div>
          <p className="number">{card.toString()}</p>
          <p>Bus and train cap {formatGhs(ECONOMICS.dailyCap)} KGHS</p>
          {qr ? (
            <div className="qr">
              <img alt={`QR code for KwanPass card ${card.toString()}`} src={qr} />
            </div>
          ) : null}
        </article>
        <section className="panel">
          <p className="eyebrow">Balance</p>
          <p className="balance" data-testid="balance" aria-busy={balance === null}>
            {balance === null ? "Loading balance…" : <>{formatGhs(balance)} <small>KGHS</small></>}
          </p>
        </section>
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
          <div className="row">
            {amounts.map((amount) => (
              <button key={amount} className="button secondary grow" type="button" aria-pressed={ghs === amount} onClick={() => setGhs(amount)}>
                {amount}
              </button>
            ))}
          </div>
          <button className="button wide" type="button" data-testid="topup" disabled={busy || phase === "pending"} onClick={() => void topUp()}>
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
          {history.length === 0 ? <p className="hint">No trips on this card yet.</p> : null}
          <ul className="history" data-testid="history">
            {history.filter((entry) => entry.kind !== "withdraw").map((entry) => (
              <li key={`${entry.txHash}-${entry.kind}`}>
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
    </Shell>
  );
}

function label(entry: HistoryEntry): string {
  if (entry.kind === "topup") return "Top up";
  if (entry.kind === "bus") return "Bus";
  if (entry.kind === "train") return "Train";
  if (entry.kind === "taxi") return "Taxi";
  return "Withdraw";
}
