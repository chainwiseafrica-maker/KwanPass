import { useEffect, useRef, useState } from "react";
import {
  MAX_BATCH,
  TAP_STATUS,
  applyBatchResults,
  capRemaining,
  chunkPending,
  decideOfflineTap,
  decodeCardPayload,
  explainError,
  loadHistory,
  nextClientSeq,
  parseCardId,
  parseLedgerTime,
  readCardBlocked,
  readCfg,
  readLastBus,
  readMaxBatch,
  readSpentToday,
  statusCode,
  statusLabel,
  terminalTapNote,
  readBalance,
  submitTap,
  submitTapBatch,
  TESTNET_PASSPHRASE,
  type OfflineSnapshot,
  type OutboxRecord,
  type TapBatchOutput,
} from "@kwanpass/clients";
import { demoReady, demoTap, demoTapBatch } from "../api";
import { DEMO_CARD_EVENT, OUTBOX_RESET_EVENT, readDemoCard, writeDemoCard } from "../demo-card";
import { ALL_CARDS_EXHAUSTED, presentCapError } from "../fresh-card";
import { ensureFreshCard } from "../fresh-session";
import {
  loadLastBatch,
  loadLastSeq,
  loadOutbox,
  loadSnapshot,
  saveLastBatch,
  saveLastSeq,
  saveOutbox,
  saveSnapshot,
  type ReplayRow,
} from "../offline-db";
import { formatMoney } from "../display";
import { SheetFrame, useWake } from "../feedback";
import { useClients } from "../useClients";
import { connectWallet, walletSigner } from "../wallet";
import { Glyph } from "../ui";
import { Banner, Shell, TxLink } from "./Shell";
import { Scanner } from "./Scanner";
import { NfcTapPanel } from "./NfcTapPanel";
import { Volume2, VolumeX } from "lucide-react";
import { primeAudio, setSoundOn, signal, soundOn } from "../signal";

interface Receipt {
  ok: boolean;
  charged?: string;
  discounted?: boolean;
  capRemaining?: string;
  txHash?: string;
  error?: string;
  queued?: boolean;
  ms?: number;
}

export function ValidatorPage() {
  const { clients, error: configError } = useClients();
  const [demo, setDemo] = useState(true);
  const [address, setAddress] = useState<string | null>(null);
  const [mode, setMode] = useState<1 | 2>(1);
  const [km, setKm] = useState("3");
  const [cardText, setCardText] = useState(readDemoCard);
  const [capGate, setCapGate] = useState<"checking" | "ready" | "exhausted">("checking");
  const [cacheText, setCacheText] = useState("1001,1002");
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [offlineToggle, setOfflineToggle] = useState(false);
  const [browserOnline, setBrowserOnline] = useState(() => navigator.onLine);
  const [snapshot, setSnapshot] = useState<OfflineSnapshot | null>(null);
  const [outbox, setOutbox] = useState<OutboxRecord[]>([]);
  const [lastSeq, setLastSeq] = useState<bigint | null>(null);
  const [lastBatch, setLastBatch] = useState<ReplayRow[]>([]);
  const [syncNote, setSyncNote] = useState<string | null>(null);
  const [syncBad, setSyncBad] = useState<string | null>(null);
  const [syncHash, setSyncHash] = useState<string | null>(null);
  const [replayLines, setReplayLines] = useState<string[]>([]);
  const wasOffline = useRef(false);
  const syncing = useRef(false);
  const [sheet, setSheet] = useState(false);
  const [sound, setSound] = useState(soundOn);
  const chargingSlow = useWake(busy, 1500);

  const validatorKey = demo ? "demo-validator" : address ?? "wallet";
  const effectiveOffline = offlineToggle || !browserOnline;
  const pending = outbox.filter((item) => item.state === "pending");

  useEffect(() => {
    const onCard = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail;
      if (detail) setCardText(detail);
    };
    const onReset = () => {
      setOutbox([]);
      setLastBatch([]);
      setSyncNote("Offline outbox cleared on this phone.");
    };
    window.addEventListener(DEMO_CARD_EVENT, onCard);
    window.addEventListener(OUTBOX_RESET_EVENT, onReset);
    return () => {
      window.removeEventListener(DEMO_CARD_EVENT, onCard);
      window.removeEventListener(OUTBOX_RESET_EVENT, onReset);
    };
  }, []);

  useEffect(() => {
    if (!clients || !demo) {
      setCapGate("ready");
      return;
    }
    let stop = false;
    setCapGate("checking");
    ensureFreshCard(clients)
      .then((result) => {
        if (!stop) setCapGate(result.exhausted ? "exhausted" : "ready");
      })
      .catch(() => {
        if (!stop) setCapGate("ready");
      });
    return () => {
      stop = true;
    };
  }, [clients, demo]);

  useEffect(() => {
    const on = () => setBrowserOnline(true);
    const off = () => setBrowserOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([loadSnapshot(), loadOutbox(), loadLastSeq(validatorKey), loadLastBatch()])
      .then(([storedSnapshot, storedOutbox, storedSeq, storedBatch]) => {
        if (cancelled) return;
        setSnapshot(storedSnapshot);
        setOutbox(storedOutbox);
        setLastSeq(storedSeq);
        setLastBatch(storedBatch);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [validatorKey]);

  useEffect(() => {
    if (wasOffline.current && !effectiveOffline && pending.length > 0) {
      void syncBatch();
    }
    wasOffline.current = effectiveOffline;
    // syncBatch closes over the latest outbox via state; the toggle edge is the trigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveOffline]);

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
      setCardText(decodeCardPayload(value).toString());
    } catch (error) {
      setReceipt({ ok: false, error: error instanceof Error ? error.message : "That QR is not a card." });
    }
  }

  function cardList(): bigint[] {
    const ids = new Set<bigint>();
    for (const part of cacheText.split(/[\s,]+/)) {
      if (!part) continue;
      ids.add(parseCardId(part));
    }
    if (cardText.trim()) ids.add(parseCardId(cardText));
    return [...ids];
  }

  async function refreshSnapshot() {
    if (!clients) throw new Error("The Testnet config is still loading.");
    setBusy(true);
    setReceipt(null);
    try {
      const cards = cardList();
      const [cfg, maxBatch, latest] = await Promise.all([
        readCfg(clients),
        readMaxBatch(clients),
        clients.server.getLatestLedger(),
      ]);
      const views: OfflineSnapshot["cards"] = {};
      await Promise.all(
        cards.map(async (card) => {
          const [balance, blocked, spent, lastBus] = await Promise.all([
            readBalance(clients, card),
            readCardBlocked(clients, card),
            readSpentToday(clients, card),
            readLastBus(clients, card),
          ]);
          views[card.toString()] = { balance, blocked, spent, lastBus };
        }),
      );
      const next: OfflineSnapshot = {
        fetchedAt: new Date().toISOString(),
        ledgerTime: parseLedgerTime(latest.closeTime),
        maxBatch: maxBatch || MAX_BATCH,
        rules: {
          dailyCap: cfg.daily_cap,
          busFare: cfg.bus_fare,
          trainFare: cfg.train_fare,
          discountBps: cfg.discount_bps,
          windowSecs: cfg.window_secs,
        },
        cards: views,
      };
      setSnapshot(next);
      await saveSnapshot(next);
    } catch (error) {
      setReceipt({ ok: false, error: presentCapError(explainError(error, "fare")) });
    } finally {
      setBusy(false);
    }
  }

  async function queueTap(card: bigint, kilometres: number) {
    if (!snapshot) throw new Error("Refresh the snapshot while online before going offline.");
    const started = performance.now();
    const outcome = decideOfflineTap(snapshot, card, mode, kilometres);
    const ms = Math.max(0, Math.round(performance.now() - started));
    if (!outcome.queued) {
      setReceipt({ ok: false, error: statusLabel(outcome.status), ms });
      return;
    }
    const seq = nextClientSeq(lastSeq);
    const item: OutboxRecord = {
      clientSeq: seq,
      card,
      mode,
      km: kilometres,
      state: "pending",
      status: TAP_STATUS.Ok,
      charged: outcome.charged,
      discounted: outcome.discounted,
    };
    const nextOutbox = [...outbox, item];
    setLastSeq(seq);
    setSnapshot(outcome.snapshot);
    setOutbox(nextOutbox);
    setReceipt({
      ok: true,
      queued: true,
      charged: outcome.charged.toString(),
      discounted: outcome.discounted,
      capRemaining: (outcome.snapshot.rules.dailyCap - outcome.snapshot.cards[card.toString()].spent).toString(),
      ms,
    });
    await Promise.all([saveLastSeq(validatorKey, seq), saveSnapshot(outcome.snapshot), saveOutbox(nextOutbox)]);
  }

  async function tap() {
    setBusy(true);
    setReceipt(null);
    try {
      let card = parseCardId(cardText);
      if (demo && clients) {
        try {
          const fresh = await ensureFreshCard(clients);
          if (fresh.exhausted) {
            setReceipt({ ok: false, error: ALL_CARDS_EXHAUSTED });
            return;
          }
          if (fresh.switched && cardText.trim() === String(fresh.from)) {
            card = BigInt(fresh.card);
            setCardText(String(fresh.card));
          }
        } catch {
          // The chain probe failed. Charge the card the rider already has.
        }
      }
      writeDemoCard(card.toString());
      const kilometres = Number(km);
      if (!Number.isInteger(kilometres) || kilometres < 0) throw new Error("Enter kilometres as a whole number.");
      if (effectiveOffline) {
        await queueTap(card, kilometres);
        return;
      }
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
        throw new Error("Connect a wallet, or keep the hosted signer on.");
      }
    } catch (error) {
      setReceipt({ ok: false, error: presentCapError(explainError(error, "fare")) });
    } finally {
      setBusy(false);
    }
  }

  async function sendBatch(rows: ReplayRow[]): Promise<{ hash: string; results: TapBatchOutput[] }> {
    if (demo) {
      const ready = await demoReady();
      if (ready) throw new Error(ready);
      const sent = await demoTapBatch(
        rows.map((row) => ({
          card: row.card.toString(),
          mode: row.mode,
          km: row.km,
          clientSeq: row.clientSeq.toString(),
        })),
      );
      return {
        hash: sent.txHash,
        results: sent.results.map((row) => ({
          clientSeq: BigInt(row.clientSeq),
          card: BigInt(row.card),
          status: statusCode(row.status),
          charged: BigInt(row.charged),
          discounted: row.discounted,
        })),
      };
    }
    if (!clients || !address) throw new Error("Connect a wallet, or keep the hosted signer on.");
    const signer = walletSigner(address, TESTNET_PASSPHRASE);
    const sent = await submitTapBatch(clients, signer, rows);
    return { hash: sent.hash, results: sent.result };
  }

  async function syncBatch() {
    if (syncing.current || effectiveOffline) return;
    const waiting = outbox.filter((item) => item.state === "pending").sort((a, b) => (a.clientSeq < b.clientSeq ? -1 : 1));
    if (waiting.length === 0) return;
    syncing.current = true;
    setBusy(true);
    setSyncBad(null);
    setSyncNote(null);
    setReplayLines([]);
    try {
      let current = outbox;
      const submitted: ReplayRow[] = [];
      let lastHash = "";
      let chargedCount = 0;
      const size = snapshot?.maxBatch || MAX_BATCH;
      for (const chunk of chunkPending(waiting, size)) {
        const rows = chunk.map((item) => ({
          card: item.card,
          mode: item.mode,
          km: item.km,
          clientSeq: item.clientSeq,
        }));
        const sent = await sendBatch(rows);
        lastHash = sent.hash;
        chargedCount += sent.results.filter((row) => row.status === TAP_STATUS.Ok).length;
        current = applyBatchResults(current, sent.results, sent.hash);
        submitted.push(...rows);
        setOutbox(current);
        await saveOutbox(current);
      }
      setLastBatch(submitted);
      await saveLastBatch(submitted);
      setSyncHash(lastHash);
      setSyncNote(`Synced ${submitted.length} taps, ${chargedCount} charged.`);
    } catch (error) {
      setSyncBad(presentCapError(explainError(error, "fare")));
    } finally {
      syncing.current = false;
      setBusy(false);
    }
  }

  async function replayBatch() {
    if (lastBatch.length === 0 || effectiveOffline) return;
    setBusy(true);
    setSyncBad(null);
    setReplayLines([]);
    try {
      const size = snapshot?.maxBatch || MAX_BATCH;
      const lines: string[] = [];
      let hash = "";
      for (const chunk of chunkPending(lastBatch, size)) {
        const sent = await sendBatch(chunk);
        hash = sent.hash;
        for (const result of sent.results) {
          const label = statusLabel(result.status);
          const extra = result.status === TAP_STATUS.Duplicate ? " · no extra charge" : "";
          lines.push(`#${result.clientSeq.toString()} ${label}${extra}`);
        }
      }
      setSyncHash(hash);
      setReplayLines(lines);
      setSyncNote("Re-sync finished. Duplicate tap means the tap was already settled.");
    } catch (error) {
      setSyncBad(presentCapError(explainError(error, "fare")));
    } finally {
      setBusy(false);
    }
  }

  const fetched = snapshot ? new Date(snapshot.fetchedAt) : null;

  useEffect(() => {
    if (!receipt) return;
    setSheet(true);
    signal(!receipt.ok ? "bad" : receipt.queued ? "queued" : "ok");
  }, [receipt]);

  function toggleSound() {
    setSoundOn(!sound);
    setSound(!sound);
    if (!sound) primeAudio();
  }

  return (
    <Shell
      role="Validator"
      title={mode === 1 ? "Bus tap" : "Train tap"}
      lede="Charge a bus or train fare. If the signal drops, this phone holds the tap and sends the batch when the network returns."
      actions={
        <button className="icon-button" type="button" aria-pressed={sound} aria-label={sound ? "Turn tap sound off" : "Turn tap sound on"} onClick={toggleSound}>
          {sound ? <Volume2 size={20} aria-hidden="true" /> : <VolumeX size={20} aria-hidden="true" />}
        </button>
      }
    >
      {configError ? <Banner kind="bad">{configError}</Banner> : null}
      <div className={`split-2 mode-${mode === 1 ? "bus" : "train"}`}>
        <div className="stack">
          <div className="status-sticky">
            <p className={`pill ${effectiveOffline ? "off" : "on"}`} data-testid="link-state">
              {effectiveOffline ? "Offline" : "Online"}
              {browserOnline ? "" : " · browser has no network"}
            </p>
          </div>
          <div className="segment big" role="group" aria-label="Mode">
            <button type="button" data-testid="mode-bus" aria-pressed={mode === 1} onClick={() => setMode(1)}>
              <Glyph kind="bus" />
              <span>Bus<small>GHS 5.00</small></span>
            </button>
            <button type="button" data-testid="mode-train" aria-pressed={mode === 2} onClick={() => setMode(2)}>
              <Glyph kind="train" />
              <span>Train<small>GHS 8.00</small></span>
            </button>
          </div>
          <p className="hint">A train within an hour of a bus on this card is GHS 4.00.</p>
          <label>
            Card number
            <input data-testid="card-manual" inputMode="numeric" value={cardText} onChange={(event) => setCardText(event.target.value)} />
          </label>
          <div className="action-bar">
            <button className={`button xl wide${busy ? " is-sending" : ""}`} type="button" data-testid="tap-submit" disabled={busy || (demo && capGate !== "ready")} onClick={() => { primeAudio(); void tap(); }}>
              {capGate === "checking" && demo
                ? "Checking today's cap…"
                : capGate === "exhausted" && demo
                  ? "Daily cap used on these cards"
                  : busy
                    ? (chargingSlow ? "Waking the network…" : "Tap sent…")
                    : effectiveOffline
                      ? "Queue tap"
                      : "Charge tap"}
            </button>
          </div>
          {busy && !receipt ? <p className="banner ok" role="status">Tap sent. Waiting for confirmation.</p> : null}
          <label className="check">
            <input
              data-testid="offline-toggle"
              type="checkbox"
              checked={offlineToggle || !browserOnline}
              onChange={(event) => setOfflineToggle(event.target.checked)}
            />
            Offline mode
          </label>
          <details className="fold">
            <summary>Trip distance</summary>
            <label>
              Kilometres
              <input data-testid="km" inputMode="numeric" value={km} onChange={(event) => setKm(event.target.value)} />
            </label>
            <p className="hint">Kilometres are stored on the tap. Bus and train fares stay flat.</p>
          </details>
          {receipt ? (
            <SheetFrame open={sheet} onClose={() => setSheet(false)} labelledBy="receipt-title">
              <article className={`receipt tap-result ${receipt.ok ? (receipt.queued ? "ok queued" : "ok") : "bad"}`} data-testid="receipt">
                <div className={`stamp ${receipt.ok ? "ok" : "bad"}`} aria-hidden="true">
                  {receipt.ok ? (
                    <svg className="check-svg" viewBox="0 0 72 72">
                      <circle cx="36" cy="36" r="28" />
                      <path d="M22 37 l10 10 18-22" />
                    </svg>
                  ) : "!"}
                </div>
                <h2 id="receipt-title">{receipt.ok ? (receipt.queued ? "Queued" : "Fare charged") : "Tap rejected"}</h2>
                {receipt.ok ? (
                  <p className="tap-fare" aria-hidden="true">{formatMoney(BigInt(receipt.charged ?? "0"))}</p>
                ) : null}
                {receipt.ok ? (
                  <dl>
                    <dt>Fare</dt>
                    <dd data-testid="receipt-fare">{formatMoney(BigInt(receipt.charged ?? "0"))}</dd>
                    <dt>Transfer discount</dt>
                    <dd data-testid="receipt-discount">{receipt.discounted ? "Applied" : "None"}</dd>
                    <dt>Daily cap left</dt>
                    <dd data-testid="receipt-cap">{formatMoney(BigInt(receipt.capRemaining ?? "0"))}</dd>
                    {receipt.ms !== undefined ? (
                      <>
                        <dt>Check</dt>
                        <dd data-testid="offline-ms">{receipt.ms} ms</dd>
                      </>
                    ) : null}
                  </dl>
                ) : (
                  <Banner kind="bad">{receipt.error}</Banner>
                )}
                {receipt.queued ? <p className="hint">Held on this phone until you sync. The fare was priced here.</p> : null}
                {receipt.txHash ? <TxLink hash={receipt.txHash} /> : null}
              </article>
            </SheetFrame>
          ) : (
            <p className="hint">A charge shows the fare, any transfer discount, the cap still left, and a Stellar Expert link.</p>
          )}
          <section className="panel stack">
            <h2>Outbox <span className="badge" data-testid="outbox-count">{pending.length} pending</span></h2>
            {outbox.length === 0 ? (
              <div className="empty">
                <p>No taps stored on this phone.</p>
                <p className="hint">Queued taps wait here until the network returns, then sync as one batch.</p>
              </div>
            ) : null}
            <ul className="history" data-testid="outbox-list">
              {outbox.map((item) => (
                <li key={item.clientSeq.toString()}>
                  <span>#{item.clientSeq.toString()} · card {item.card.toString()} · {item.mode === 2 ? "Train" : "Bus"}</span>
                  <strong>{item.state === "pending" ? "Pending" : statusLabel(item.status ?? TAP_STATUS.Ok)}</strong>
                  <span className="hint">{formatMoney(item.charged ?? 0n)}{item.discounted ? " · discount" : ""}{item.status !== undefined && terminalTapNote(item.status) ? ` · ${terminalTapNote(item.status)}` : ""}</span>
                </li>
              ))}
            </ul>
            <button className={`button wide ${pending.length > 0 ? "xl" : "secondary"}`} type="button" data-testid="sync-batch" disabled={busy || effectiveOffline || pending.length === 0} onClick={() => void syncBatch()}>
              Sync batch
            </button>
            <button className="button secondary" type="button" data-testid="resync-batch" disabled={busy || effectiveOffline || lastBatch.length === 0} onClick={() => void replayBatch()}>
              Re-sync last batch
            </button>
            {syncNote ? <Banner kind="ok">{syncNote}</Banner> : null}
            {syncBad ? <Banner kind="bad">{syncBad}</Banner> : null}
            {replayLines.length > 0 ? (
              <ul className="history" data-testid="replay-lines">
                {replayLines.map((line) => (
                  <li key={line}><span>{line}</span></li>
                ))}
              </ul>
            ) : null}
            {syncHash ? <TxLink hash={syncHash} /> : null}
          </section>
        </div>
        <div className="stack">
          <section className="panel stack">
            <h2>Offline</h2>
            <p className="hint">Save balances for cards you expect to see, while you have signal.</p>
            <label>
              Card numbers
              <input data-testid="snapshot-cards" value={cacheText} onChange={(event) => setCacheText(event.target.value)} />
            </label>
            <button className="button secondary" type="button" data-testid="snapshot-refresh" disabled={busy || effectiveOffline} onClick={() => void refreshSnapshot()}>
              {busy ? "Refreshing…" : "Save offline cards"}
            </button>
            <p className="hint" data-testid="snapshot-time">
              {fetched
                ? `Saved ${fetched.toLocaleString()} · ${Object.keys(snapshot?.cards ?? {}).length} cards`
                : "No offline cards saved yet."}
            </p>
            <Scanner onResult={applyScan} />
          </section>
        </div>
      </div>
      {clients?.config.gateway ? (
        <NfcTapPanel clients={clients} mode={mode} km={Number(km) || 0} cardText={cardText} onCard={setCardText} />
      ) : null}
      <details className="fold">
        <summary>Advanced</summary>
        <label className="check">
          <input type="checkbox" checked={demo} onChange={(event) => setDemo(event.target.checked)} />
          Sign taps on this device
        </label>
        <p className="hint">Leave this on to charge cards from this validator. Turn it off to use a connected wallet.</p>
        <button className="button secondary" type="button" onClick={connect}>
          {address ? `Wallet ${address.slice(0, 4)}…${address.slice(-4)}` : "Connect wallet"}
        </button>
      </details>
    </Shell>
  );
}
