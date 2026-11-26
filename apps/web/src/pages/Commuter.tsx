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
import { demoBlock, demoTopUp } from "../api";
import { useClients } from "../useClients";
import { Banner, Shell, TxLink } from "./Shell";

const amounts = ["20", "50", "100"];

export function CommuterPage() {
  const { clients, error: configError } = useClients();
  const [cardText, setCardText] = useState("1001");
  const [card, setCard] = useState(1001n);
  const [balance, setBalance] = useState<bigint | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [qr, setQr] = useState("");
  const [ghs, setGhs] = useState("50");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [bad, setBad] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<string | null>(null);

  const payload = useMemo(() => encodeCardPayload(card), [card]);

  useEffect(() => {
    QRCode.toDataURL(payload, { margin: 1, width: 336 }).then(setQr).catch(() => setQr(""));
  }, [payload]);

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

  function switchCard() {
    try {
      setCard(parseCardId(cardText));
      setBad(null);
    } catch (error) {
      setBad(error instanceof Error ? error.message : "Enter a card number.");
    }
  }

  async function topUp() {
    setBusy(true);
    setBad(null);
    try {
      const result = await demoTopUp(card.toString(), ghs);
      setBalance(BigInt(result.balance));
      setTxHash(result.txHash);
      setMessage(`Added ${ghs} KGHS.`);
      if (clients) setHistory(await loadHistory(clients, card));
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
          <p className="balance" data-testid="balance">
            {balance === null ? "…" : formatGhs(balance)} <small>KGHS</small>
          </p>
        </section>
        <section className="panel stack">
          <h2>Top up (Demo MoMo/Card)</h2>
          <p className="hint">A local demo service pays from the Testnet pool. It does not charge a real wallet.</p>
          <div className="row">
            {amounts.map((amount) => (
              <button key={amount} className="button secondary grow" type="button" aria-pressed={ghs === amount} onClick={() => setGhs(amount)}>
                {amount}
              </button>
            ))}
          </div>
          <button className="button wide" type="button" data-testid="topup" disabled={busy} onClick={topUp}>
            {busy ? "Submitting…" : `Top up ${ghs} KGHS`}
          </button>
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
                <a href={explorerTx(entry.txHash)} target="_blank" rel="noreferrer">Explorer</a>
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
