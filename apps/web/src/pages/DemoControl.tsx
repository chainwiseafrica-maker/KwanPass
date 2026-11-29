import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useDialog } from "../feedback";
import { explorerContract, parseLedgerTime } from "@kwanpass/clients";
import { OUTBOX_RESET_EVENT } from "../demo-card";
import { clearOutbox } from "../offline-db";
import { useClients } from "../useClients";

type Health = "Checking…" | "up" | "unreachable" | "not configured";

/**
 * Network status sheet. There is no hosted signer any more: the only "demo" here is a
 * clearly labelled Try it that uses the real flow (passkey wallet, real Paystack test checkout).
 */
export function DemoControl() {
  const { clients } = useClients();
  const [open, setOpen] = useState(false);
  const [ledger, setLedger] = useState<{ seq: string; at: string } | null>(null);
  const dialogRef = useDialog(open, () => setOpen(false));
  const [relay, setRelay] = useState<Health>("Checking…");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [bad, setBad] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let stop = false;
    const tick = async () => {
      if (!clients) return;
      const gateway = clients.config.gateway;
      if (!gateway) setRelay("not configured");
      else {
        try {
          const response = await fetch(`${gateway.url.replace(/\/$/, "")}/api/health`);
          if (!stop) setRelay(response.ok ? "up" : "unreachable");
        } catch {
          if (!stop) setRelay("unreachable");
        }
      }
      try {
        const latest = await clients.server.getLatestLedger();
        if (stop) return;
        const seconds = parseLedgerTime(latest.closeTime);
        setLedger({ seq: String(latest.sequence), at: new Date(Number(seconds) * 1000).toISOString() });
      } catch {
        if (!stop) setLedger(null);
      }
    };
    void tick();
    const timer = window.setInterval(() => void tick(), 15_000);
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
  }, [open, clients]);

  useEffect(() => {
    document.documentElement.classList.toggle("demo-open", open);
    return () => document.documentElement.classList.remove("demo-open");
  }, [open]);

  async function resetOutbox() {
    setBusy(true);
    setBad(null);
    try {
      await clearOutbox();
      window.dispatchEvent(new Event(OUTBOX_RESET_EVENT));
      setNote("Offline outbox cleared on this phone.");
    } catch (error) {
      setBad(error instanceof Error ? error.message : "The outbox did not clear.");
    } finally {
      setBusy(false);
    }
  }

  const contracts = clients?.config.contracts;
  const relayUp = relay === "up";

  return (
    <div className="demo-dock">
      {open ? (
        <>
          <button type="button" className="sheet-scrim" aria-label="Dismiss" onClick={() => setOpen(false)} />
          <aside id="demo-control" className="sheet network-sheet stack" ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="network-title">
            <div className="sheet-head">
              <h2 id="network-title">Network status</h2>
              <button className="icon-button" type="button" data-sheet-focus aria-label="Close" onClick={() => setOpen(false)}>×</button>
            </div>
            <p className="hint">Stellar Testnet</p>
            <p data-testid="demo-ledger">{ledger ? `Ledger ${ledger.seq} · ${relativeTime(ledger.at)}` : "Ledger time unavailable"}</p>
            <p data-testid="demo-health">
              <span className={`health-dot ${relayUp ? "on" : "off"}`} aria-hidden="true" />
              Fee relay {relayUp ? "up" : relay}.
            </p>
            <p className="eyebrow">Contracts</p>
            {contracts ? (
              <ul className="contract-list">
                <li><a href={explorerContract(contracts.fareEngine)}>Fare engine</a></li>
                <li><a href={explorerContract(contracts.taxiTariff)}>Taxi tariff</a></li>
                <li><a href={explorerContract(contracts.settlement)}>Settlement</a></li>
                <li><a href={explorerContract(contracts.kghsSac)}>KGHS asset</a></li>
              </ul>
            ) : (
              <p className="hint">Loading contract links…</p>
            )}
            <section className="stack" data-testid="try-it" aria-labelledby="tryit-title">
              <p className="eyebrow" id="tryit-title">Try it (Testnet, real flow)</p>
              <p className="hint">
                Creates a real passkey wallet on this device, links a card to it, and tops up through the
                KwanPass anchor with Paystack&apos;s test checkout (MoMo number 0551234987, or card 4084 0840 8408 4081,
                expiry any future date, CVV 408). No keys are held by KwanPass for you.
              </p>
              <Link className="button" to="/wallet" onClick={() => setOpen(false)}>Try it: create a wallet</Link>
            </section>
            <details className="fold">
              <summary>Tools</summary>
              <button className="button secondary" type="button" data-testid="demo-reset" disabled={busy} onClick={() => void resetOutbox()}>
                {busy ? "Clearing…" : "Clear offline taps"}
              </button>
              {note ? <p className="banner ok" role="status">{note}</p> : null}
              {bad ? <p className="banner bad" role="alert">{bad}</p> : null}
            </details>
          </aside>
        </>
      ) : null}
      <button className="button secondary demo-toggle" type="button" data-testid="demo-toggle" aria-label="Network status" aria-expanded={open} aria-controls="demo-control" onClick={() => setOpen(true)}>
        Network
      </button>
    </div>
  );
}

function relativeTime(iso: string): string {
  const then = Date.parse(iso);
  if (!Number.isFinite(then)) return "time unavailable";
  const seconds = Math.max(0, Math.round((Date.now() - then) / 1000));
  if (seconds < 45) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 36) return `${hours} h ago`;
  return `${Math.round(hours / 24)} d ago`;
}
