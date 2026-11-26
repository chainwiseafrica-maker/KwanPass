import { useState } from "react";
import {
  capRemaining,
  decodeCardPayload,
  explainError,
  formatGhs,
  loadHistory,
  parseCardId,
  submitTap,
  TESTNET_PASSPHRASE,
} from "@kwanpass/clients";
import { demoReady, demoTap } from "../api";
import { useClients } from "../useClients";
import { connectWallet, walletSigner } from "../wallet";
import { Banner, Shell, TxLink } from "./Shell";
import { Scanner } from "./Scanner";

interface Receipt {
  ok: boolean;
  charged?: string;
  discounted?: boolean;
  capRemaining?: string;
  txHash?: string;
  error?: string;
}

export function ValidatorPage() {
  const { clients, error: configError } = useClients();
  const [demo, setDemo] = useState(true);
  const [address, setAddress] = useState<string | null>(null);
  const [mode, setMode] = useState<1 | 2>(1);
  const [km, setKm] = useState("3");
  const [cardText, setCardText] = useState("1001");
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState<Receipt | null>(null);

  async function connect() {
    try {
      setAddress(await connectWallet());
      setDemo(false);
    } catch (error) {
      setReceipt({ ok: false, error: error instanceof Error ? error.message : "The wallet did not connect." });
    }
  }

  function applyScan(value: string) {
    try {
      const card = decodeCardPayload(value);
      setCardText(card.toString());
    } catch (error) {
      setReceipt({ ok: false, error: error instanceof Error ? error.message : "That QR is not a card." });
    }
  }

  async function tap() {
    setBusy(true);
    setReceipt(null);
    try {
      const card = parseCardId(cardText);
      const kilometres = Number(km);
      if (!Number.isInteger(kilometres) || kilometres < 0) throw new Error("Enter kilometres as a whole number.");
      if (demo) {
        const ready = await demoReady();
        if (ready) throw new Error(ready);
        const result = await demoTap(card.toString(), mode, kilometres);
        setReceipt({
          ok: true,
          charged: result.charged,
          discounted: result.discounted,
          capRemaining: result.capRemaining,
          txHash: result.txHash,
        });
      } else if (clients && address) {
        const signer = walletSigner(address, TESTNET_PASSPHRASE);
        const sent = await submitTap(clients, signer, card, mode, kilometres);
        const history = await loadHistory(clients, card);
        const event = history.find((entry) => entry.txHash === sent.hash);
        setReceipt({
          ok: true,
          charged: sent.result.toString(),
          discounted: event?.discounted ?? false,
          capRemaining: capRemaining(history).toString(),
          txHash: sent.hash,
        });
      } else {
        throw new Error("Connect a wallet or turn demo mode on.");
      }
    } catch (error) {
      setReceipt({ ok: false, error: explainError(error, "fare") });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell role="Validator">
      <h1>{mode === 1 ? "Bus" : "Train"} tap</h1>
      <p className="lede">A registered validator signs the fare. Demo mode uses the Testnet validator identity.</p>
      {configError ? <Banner kind="bad">{configError}</Banner> : null}
      <div className="stack">
        <label className="check">
          <input type="checkbox" checked={demo} onChange={(event) => setDemo(event.target.checked)} />
          Demo mode
        </label>
        <button className="button secondary" type="button" onClick={connect}>
          {address ? `Wallet ${address.slice(0, 4)}…${address.slice(-4)}` : "Connect wallet"}
        </button>
        <div className="segment" role="group" aria-label="Mode">
          <button type="button" data-testid="mode-bus" aria-pressed={mode === 1} onClick={() => setMode(1)}>Bus</button>
          <button type="button" data-testid="mode-train" aria-pressed={mode === 2} onClick={() => setMode(2)}>Train</button>
        </div>
        <label>
          Kilometres
          <input data-testid="km" inputMode="numeric" value={km} onChange={(event) => setKm(event.target.value)} />
        </label>
        <p className="hint">Kilometres are stored on the tap. Bus and train fares stay flat.</p>
        <Scanner onResult={applyScan} />
        <label>
          Card number
          <input data-testid="card-manual" inputMode="numeric" value={cardText} onChange={(event) => setCardText(event.target.value)} />
        </label>
        <button className="button wide" type="button" data-testid="tap-submit" disabled={busy} onClick={tap}>
          {busy ? "Submitting…" : "Charge tap"}
        </button>
        {receipt ? (
          <article className={`receipt ${receipt.ok ? "ok" : "bad"}`} data-testid="receipt">
            <h2>{receipt.ok ? "Fare charged" : "Tap rejected"}</h2>
            {receipt.ok ? (
              <dl>
                <dt>Fare</dt>
                <dd data-testid="receipt-fare">{formatGhs(BigInt(receipt.charged ?? "0"))} KGHS</dd>
                <dt>Transfer discount</dt>
                <dd data-testid="receipt-discount">{receipt.discounted ? "Applied" : "None"}</dd>
                <dt>Daily cap left</dt>
                <dd data-testid="receipt-cap">{formatGhs(BigInt(receipt.capRemaining ?? "0"))} KGHS</dd>
              </dl>
            ) : (
              <Banner kind="bad">{receipt.error}</Banner>
            )}
            {receipt.txHash ? <TxLink hash={receipt.txHash} /> : null}
          </article>
        ) : null}
      </div>
    </Shell>
  );
}
