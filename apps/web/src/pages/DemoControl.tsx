import { useEffect, useState } from "react";
import {
  explorerContract,
  explainError,
  formatGhs,
  parseCardId,
  parseLedgerTime,
  readCfg,
  readSpentToday,
} from "@kwanpass/clients";
import { demoReady, initiateTopUp, paymentStatus } from "../api";
import { apiPath, signerPath } from "../endpoints";
import { DEMO_CARD_EVENT, readDemoCard, writeDemoCard, OUTBOX_RESET_EVENT } from "../demo-card";
import { hasPitchRoom, nextDemoCard } from "../fresh-card";
import { clearOutbox } from "../offline-db";
import { useClients } from "../useClients";
import { TxLink } from "./Shell";

interface Health {
  api: string;
  signer: string;
}

export function DemoControl() {
  const { clients } = useClients();
  const [open, setOpen] = useState(false);
  const [allowed, setAllowed] = useState(false);
  const [cardText, setCardText] = useState(readDemoCard);
  const [ledger, setLedger] = useState<string>("Loading ledger time…");
  const [health, setHealth] = useState<Health>({ api: "Checking…", signer: "Checking…" });
  const [busy, setBusy] = useState<"topup" | "fresh" | "reset" | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [bad, setBad] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<string | null>(null);
  const [directTopUp, setDirectTopUp] = useState<boolean | null>(null);

  useEffect(() => {
    let stop = false;
    demoReady()
      .then((error) => {
        if (!stop) setAllowed(error === null);
      })
      .catch(() => {
        if (!stop) setAllowed(false);
      });
    const onCard = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail;
      if (detail) setCardText(detail);
    };
    window.addEventListener(DEMO_CARD_EVENT, onCard);
    return () => {
      stop = true;
      window.removeEventListener(DEMO_CARD_EVENT, onCard);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    let stop = false;
    const tick = async () => {
      try {
        const [api, signer] = await Promise.all([
          fetch(apiPath("/api/health")).then(async (response) => {
            if (!response.ok) return "unreachable";
            const body = (await response.json()) as { ok?: boolean; signer?: string };
            if (!body.ok) return "unreachable";
            return body.signer === "missing" ? "up, signer missing" : "up";
          }),
          demoReady(),
        ]);
        if (stop) return;
        setHealth({ api, signer: signer ? "keys missing" : "ready" });
        const signerHealth = await fetch(signerPath("/api/health")).then(async (response) => (
          response.ok ? response.json() as Promise<{ directTopUp?: boolean }> : null
        )).catch(() => null);
        if (!stop) setDirectTopUp(signerHealth?.directTopUp === true);
      } catch {
        if (!stop) setHealth({ api: "unreachable", signer: "unknown" });
      }
      if (!clients) return;
      try {
        const latest = await clients.server.getLatestLedger();
        if (stop) return;
        const seconds = parseLedgerTime(latest.closeTime);
        const stamp = new Date(Number(seconds) * 1000).toISOString().replace(".000Z", "Z");
        setLedger(`${latest.sequence} · ${stamp}`);
      } catch {
        if (!stop) setLedger("Ledger time unavailable");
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
    const shown = open && allowed;
    document.documentElement.classList.toggle("demo-open", shown);
    return () => document.documentElement.classList.remove("demo-open");
  }, [open, allowed]);

  if (!allowed) return null;

  async function topUp() {
    setBusy("topup");
    setBad(null);
    setNote(null);
    setTxHash(null);
    try {
      const card = parseCardId(cardText);
      writeDemoCard(card.toString());
      const started = await initiateTopUp({ card: card.toString(), amount: "50", method: "momo" });
      const approved = await fetch(started.confirmation_url, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ action: "approve", phone: "0244123456" }),
      });
      if (!approved.ok) throw new Error("The sandbox did not approve the top-up.");
      let hash: string | null = null;
      for (let attempt = 0; attempt < 40; attempt += 1) {
        const status = await paymentStatus(started.payment_ref);
        if (status.status === "credited" && status.tx_hash) {
          hash = status.tx_hash;
          break;
        }
        if (status.status === "failed") throw new Error("The top-up was declined.");
        await new Promise((resolve) => setTimeout(resolve, 1500));
      }
      if (!hash) throw new Error("The top-up is still confirming. Check the card balance in a moment.");
      setTxHash(hash);
      setNote(`Added 50 KGHS to card ${card.toString()}.`);
    } catch (error) {
      setBad(explainError(error));
    } finally {
      setBusy(null);
    }
  }

  async function pickFresh() {
    if (!clients) {
      setBad("The Testnet config is still loading.");
      return;
    }
    setBusy("fresh");
    setBad(null);
    setNote(null);
    try {
      const current = Number(parseCardId(cardText));
      const cfg = await readCfg(clients);
      for (const id of nextDemoCard(current)) {
        const spent = await readSpentToday(clients, BigInt(id));
        if (hasPitchRoom(spent, cfg.daily_cap, cfg.bus_fare, cfg.train_fare, cfg.discount_bps)) {
          const chosen = String(id);
          setCardText(chosen);
          writeDemoCard(chosen);
          setNote(`Card ${chosen} has ${formatGhs(cfg.daily_cap - spent)} KGHS of cap left.`);
          return;
        }
      }
      setBad("Every demo card from 1001 to 1040 is at the daily cap.");
    } catch (error) {
      setBad(explainError(error, "fare"));
    } finally {
      setBusy(null);
    }
  }

  async function resetOutbox() {
    setBusy("reset");
    setBad(null);
    try {
      await clearOutbox();
      window.dispatchEvent(new Event(OUTBOX_RESET_EVENT));
      setNote("Offline outbox cleared on this phone.");
    } catch (error) {
      setBad(error instanceof Error ? error.message : "The outbox did not clear.");
    } finally {
      setBusy(null);
    }
  }

  const contracts = clients?.config.contracts;

  return (
    <div className="demo-dock">
      {open ? (
        <aside id="demo-control" className="demo-drawer panel stack" aria-label="Demo Control">
          <h2>Demo Control</h2>
          <p className="hint">Testnet only. Signing keys stay on the demo service.</p>
          <p className="eyebrow">Network</p>
          <p>Test SDF Network ; September 2015</p>
          <p data-testid="demo-ledger">Ledger {ledger}</p>
          <p className="eyebrow">Health</p>
          <p data-testid="demo-health">API {health.api}. Demo signer {health.signer}.</p>
          <p className="eyebrow">Contracts</p>
          {contracts ? (
            <ul className="contract-list">
              <li><a href={explorerContract(contracts.fareEngine)}>FareEngine</a></li>
              <li><a href={explorerContract(contracts.taxiTariff)}>TaxiTariff</a></li>
              <li><a href={explorerContract(contracts.settlement)}>Settlement</a></li>
              <li><a href={explorerContract(contracts.kghsSac)}>KGHS SAC</a></li>
            </ul>
          ) : (
            <p className="hint">Loading contract ids…</p>
          )}
          <label>
            Card
            <input
              data-testid="demo-card"
              inputMode="numeric"
              value={cardText}
              onChange={(event) => setCardText(event.target.value)}
            />
          </label>
          <button className="button" type="button" data-testid="demo-topup" disabled={busy !== null} onClick={() => void topUp()}>
            {busy === "topup" ? "Topping up…" : "Sandbox top up 50 KGHS"}
          </button>
          {directTopUp === false ? (
            <p className="hint" data-testid="demo-topup-note">
              Direct pool top-up is off on this host. This button uses the sandbox MoMo path. It does not call the locked route.
            </p>
          ) : null}
          <button className="button secondary" type="button" data-testid="demo-fresh" disabled={busy !== null} onClick={() => void pickFresh()}>
            {busy === "fresh" ? "Checking caps…" : "Pick fresh card"}
          </button>
          <button className="button secondary" type="button" data-testid="demo-reset" disabled={busy !== null} onClick={() => void resetOutbox()}>
            {busy === "reset" ? "Clearing…" : "Reset offline outbox"}
          </button>
          {note ? <p className="banner ok" role="status">{note}</p> : null}
          {bad ? <p className="banner bad" role="alert">{bad}</p> : null}
          {txHash ? <TxLink hash={txHash} /> : null}
        </aside>
      ) : null}
      <button
        className="button demo-toggle"
        type="button"
        data-testid="demo-toggle"
        aria-label="Demo Control"
        aria-expanded={open}
        aria-controls="demo-control"
        onClick={() => setOpen((value) => !value)}
      >
        Sandbox
      </button>
    </div>
  );
}
