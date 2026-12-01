import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  ECONOMICS,
  MAX_BATCH,
  TAP_STATUS,
  applyBatchResults,
  beginWalletTap,
  capRemaining,
  chunkPending,
  finishWalletTap,
  type WalletSeqState,
  decideOfflineTap,
  explainError,
  loadHistory,
  nextClientSeq,
  parseCardId,
  presentationOf,
  quoteTrainFare,
  parseLedgerTime,
  readCardBlocked,
  readCfg,
  readLastBus,
  readMaxBatch,
  readSpentToday,
  statusLabel,
  readBalance,
  submitTap,
  submitTapBatch,
  TESTNET_PASSPHRASE,
  type OfflineSnapshot,
  type OutboxRecord,
  type TapBatchOutput,
} from "@kwanpass/clients";
import { loadOrCreateDeviceKey, nextDeviceSeq, type DeviceKey } from "../device-key";
import { deviceTap, deviceTapBatch } from "../device-tx";
import { enrolValidator, validatorStatus, type ValidatorStatus } from "../gateway";
import { DEMO_CARD_EVENT, OUTBOX_RESET_EVENT, readDemoCard, writeDemoCard } from "../demo-card";
import { isCapMessage, presentCapError } from "../fresh-card";
import {
  loadInflightSeq,
  loadLastBatch,
  loadLastSeq,
  loadOutbox,
  loadSnapshot,
  saveInflightSeq,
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
  duplicate?: boolean;
  capped?: boolean;
  queued?: boolean;
  settling?: boolean;
  ms?: number;
}

export function ValidatorPage() {
  const setup = useLocation().pathname.endsWith("/setup");
  const { clients, error: configError } = useClients();
  // Default: this phone signs with its own device key and the relay pays fees. Connecting a wallet switches to it.
  const [useDevice, setUseDevice] = useState(true);
  const [device, setDevice] = useState<DeviceKey | null>(null);
  const [address, setAddress] = useState<string | null>(null);
  const [mode, setMode] = useState<1 | 2>(1);
  const [km, setKm] = useState("3");
  const [cardText, setCardText] = useState(readDemoCard);
  const [presented, setPresented] = useState(false);
  const [busFare, setBusFare] = useState<bigint>(ECONOMICS.busFare);
  const [trainFare, setTrainFare] = useState<bigint>(ECONOMICS.trainFare);
  const [cacheText, setCacheText] = useState("");
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  /** User explicitly chose Work offline (R5-2). Separate from the browser network flag. */
  const [workOffline, setWorkOffline] = useState(false);
  const [browserOnline, setBrowserOnline] = useState(() => navigator.onLine);
  /** Latch after a relay/Horizon failure so the next tap queues even if navigator.onLine lies. */
  const [relayUnreachable, setRelayUnreachable] = useState(false);
  const [snapshot, setSnapshot] = useState<OfflineSnapshot | null>(null);
  const [outbox, setOutbox] = useState<OutboxRecord[]>([]);
  const [lastSeq, setLastSeq] = useState<bigint | null>(null);
  const walletSeq = useRef<WalletSeqState | null>(null);
  const [lastBatch, setLastBatch] = useState<ReplayRow[]>([]);
  const [syncNote, setSyncNote] = useState<string | null>(null);
  const [syncToast, setSyncToast] = useState<string | null>(null);
  const syncToastTimer = useRef<number | null>(null);
  const [syncBad, setSyncBad] = useState<string | null>(null);
  const [syncHash, setSyncHash] = useState<string | null>(null);
  const [replayLines, setReplayLines] = useState<string[]>([]);
  const wasOffline = useRef(false);
  const syncing = useRef(false);
  const outboxRef = useRef<OutboxRecord[]>([]);
  const workOfflineRef = useRef(false);
  const [sheet, setSheet] = useState(false);
  const [present, setPresent] = useState<"tap" | "scan" | "type">("type");
  const [sound, setSound] = useState(soundOn);
  const chargingSlow = useWake(busy, 1500);

  const [devStatus, setDevStatus] = useState<ValidatorStatus | null>(null);
  const [enrolBusy, setEnrolBusy] = useState(false);
  const [enrolError, setEnrolError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function refreshStatus() {
    if (!clients?.config.gateway || !device) return;
    try {
      setDevStatus(await validatorStatus(clients, device.address));
    } catch {
      // The status is a convenience: if the gateway can't answer, the tap itself still reports the real error.
      setDevStatus(null);
    }
  }

  async function registerPhone() {
    if (!clients || !device) return;
    setEnrolBusy(true);
    setEnrolError(null);
    try {
      await enrolValidator(clients, device.address);
      await refreshStatus();
      signal("ok");
    } catch (error) {
      setEnrolError(error instanceof Error ? error.message : "Registration did not finish.");
    } finally {
      setEnrolBusy(false);
    }
  }

  const needsRegistration = useDevice && devStatus !== null && !devStatus.ready;
  useEffect(() => {
    if (!clients) return;
    let stop = false;
    readCfg(clients).then((cfg) => {
      if (stop) return;
      setBusFare(cfg.bus_fare);
      setTrainFare(cfg.train_fare);
    }).catch(() => undefined);
    return () => { stop = true; };
  }, [clients]);

  const validatorKey = useDevice ? `device:${device?.address ?? "pending"}` : address ?? "wallet";
  const effectiveOffline = workOffline || !browserOnline || relayUnreachable;
  const pending = outbox.filter((item) => item.state === "pending");
  outboxRef.current = outbox;
  workOfflineRef.current = workOffline;

  function snapshotStillFresh(snap: OfflineSnapshot | null): boolean {
    if (!snap?.fetchedAt) return false;
    const age = Date.now() - Date.parse(snap.fetchedAt);
    return Number.isFinite(age) && age >= 0 && age < 30_000;
  }

  useEffect(() => {
    const onCard = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail;
      if (detail) setCardText(detail);
      setSnapshot(null);
    };
    const onReset = () => {
      setOutbox([]);
      setLastBatch([]);
      setSyncNote("Waiting taps cleared on this phone.");
    };
    window.addEventListener(DEMO_CARD_EVENT, onCard);
    window.addEventListener(OUTBOX_RESET_EVENT, onReset);
    return () => {
      window.removeEventListener(DEMO_CARD_EVENT, onCard);
      window.removeEventListener(OUTBOX_RESET_EVENT, onReset);
    };
  }, []);

  useEffect(() => {
    if (!clients) return;
    let stop = false;
    void loadOrCreateDeviceKey(clients.config.networkPassphrase).then((key) => {
      if (!stop) setDevice(key);
    });
    return () => {
      stop = true;
    };
  }, [clients]);

  useEffect(() => {
    if (useDevice && device && clients?.config.gateway) void refreshStatus();
  }, [useDevice, device, clients]);

  useEffect(() => {
    // R5-2: Work offline is sticky until unticked. Browser offline latches Off until the online event.
    // Do not poll navigator.onLine into Online — DevTools Offline / PWAs often leave it true and the pill drifts.
    const latchOff = () => {
      if (!navigator.onLine) setBrowserOnline(false);
    };
    const on = () => {
      setBrowserOnline(true);
      setRelayUnreachable(false);
      if (!workOfflineRef.current && outboxRef.current.some((row) => row.state === "pending")) {
        window.setTimeout(() => void syncBatch(), 300);
      }
    };
    const off = () => setBrowserOnline(false);
    latchOff();
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    document.addEventListener("visibilitychange", latchOff);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
      document.removeEventListener("visibilitychange", latchOff);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([loadSnapshot(), loadOutbox(), loadLastSeq(validatorKey), loadLastBatch(), loadInflightSeq(validatorKey)])
      .then(([storedSnapshot, storedOutbox, storedSeq, storedBatch, storedInflight]) => {
        if (cancelled) return;
        const pendingRows = storedOutbox.filter((row) => row.state === "pending");
        setSnapshot(storedSnapshot);
        setOutbox(pendingRows);
        setLastSeq(storedSeq);
        setLastBatch(storedBatch);
        walletSeq.current = storedSeq === null && storedInflight === null ? null : { last: storedSeq ?? storedInflight!.seq, inflight: storedInflight };
        // After a reload, resume waiting taps once the phone is online again (tester: Send worked, auto-resume did not).
        if (navigator.onLine && !workOfflineRef.current && pendingRows.length > 0) {
          window.setTimeout(() => {
            if (!cancelled) void syncBatch();
          }, 500);
        }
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
  }, [effectiveOffline]);

  // B3-2: while online with a non-empty queue, keep trying every 10s (backoff via syncing latch).
  useEffect(() => {
    const tick = window.setInterval(() => {
      if (workOfflineRef.current || !navigator.onLine) return;
      if (!outboxRef.current.some((row) => row.state === "pending")) return;
      void syncBatch();
    }, 10_000);
    return () => window.clearInterval(tick);
  }, []);

  async function connect() {
    try {
      setAddress(await connectWallet());
      setUseDevice(false);
    } catch (error) {
      setReceipt({ ok: false, error: error instanceof Error ? error.message : "The wallet did not connect." });
    }
  }

  function applyScan(value: string) {
    const found = presentationOf(value);
    if (!found) {
      setPresented(false);
      setReceipt({ ok: false, error: "Scan the code on the rider's phone or on the card. A typed number is not a tap." });
      return;
    }
    setCardText(found.card.toString());
    setPresented(true);
    setReceipt(null);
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
      setReceipt({ ok: false, error: "Create a card on Get your card first." });
      return;
    }
    setCardText(own);
    setPresented(true);
    setReceipt(null);
  }

  /** Type-number path: a digit card id becomes the presented card (does not overwrite with this phone's card). */
  function presentTypedCard() {
    const raw = cardText.trim();
    if (!/^\d+$/.test(raw)) {
      setPresented(false);
      setReceipt({ ok: false, error: "Enter the card number using digits only." });
      return;
    }
    try {
      const card = parseCardId(raw);
      setCardText(card.toString());
      setPresented(true);
      setReceipt(null);
    } catch {
      setPresented(false);
      setReceipt({ ok: false, error: "That card number is not valid." });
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

  async function enqueueDecided(
    card: bigint,
    kilometres: number,
    charged: bigint,
    discounted: boolean,
    nextSnapshot: OfflineSnapshot,
    ms?: number,
  ) {
    const seq = nextClientSeq(walletSeq.current?.last ?? lastSeq);
    walletSeq.current = { last: seq, inflight: walletSeq.current?.inflight ?? null };
    const item: OutboxRecord = {
      clientSeq: seq,
      card,
      mode,
      km: kilometres,
      state: "pending",
      status: TAP_STATUS.Ok,
      charged,
      discounted,
    };
    const nextOutbox = [...outbox.filter((row) => row.state === "pending"), item];
    const waiting = nextOutbox.length;
    setLastSeq(seq);
    setSnapshot(nextSnapshot);
    setOutbox(nextOutbox);
    setReceipt({
      ok: true,
      queued: true,
      charged: charged.toString(),
      discounted,
      capped: charged === 0n,
      capRemaining: (nextSnapshot.rules.dailyCap - nextSnapshot.cards[card.toString()].spent).toString(),
      ms,
      error: `Saved offline. ${waiting} waiting to send.`,
    });
    await Promise.all([saveLastSeq(validatorKey, seq), saveSnapshot(nextSnapshot), saveOutbox(nextOutbox)]);
  }

  async function queueTap(card: bigint, kilometres: number) {
    if (!snapshot) throw new Error("Refresh the snapshot while online before going offline.");
    const started = performance.now();
    const outcome = decideOfflineTap(snapshot, card, mode, kilometres);
    const ms = Math.max(0, Math.round(performance.now() - started));
    if (!outcome.queued) {
      let error = statusLabel(outcome.status);
      if (outcome.status === TAP_STATUS.InsufficientBalance) {
        const view = snapshot.cards[card.toString()];
        const fare = mode === 2
          ? quoteTrainFare(snapshot.rules.trainFare, snapshot.rules.discountBps, false)
          : snapshot.rules.busFare;
        if (view) {
          error = `Low balance: ${formatMoney(view.balance)} on the card, fare ${formatMoney(fare)}.`;
        }
      }
      setReceipt({ ok: false, error, ms });
      return;
    }
    await enqueueDecided(card, kilometres, outcome.charged, outcome.discounted, outcome.snapshot, ms);
  }

  function looksOffline(error: unknown): boolean {
    if (!navigator.onLine) return true;
    const text = error instanceof Error ? error.message : String(error);
    return /Failed to fetch|ERR_CONNECTION|network|ECONNRESET|timed out|Account not found:\s*G|offline|unreachable|Queue the tap|Tick Work offline/i.test(text);
  }

  async function tap() {
    setBusy(true);
    setReceipt(null);
    try {
      if (!presented) throw new Error("Tap the card, scan its code, Use this number, or use the card on this phone.");
      const card = parseCardId(cardText);
      writeDemoCard(card.toString());
      const kilometres = Number(km);
      if (!Number.isInteger(kilometres) || kilometres < 0) throw new Error("Enter kilometres as a whole number.");
      if (effectiveOffline || !navigator.onLine) {
        if (!navigator.onLine) setBrowserOnline(false);
        await queueTap(card, kilometres);
        return;
      }
      if (useDevice) {
        if (!clients?.config.gateway || !device) throw new Error("The KwanPass relay is not configured, or this phone is still getting ready.");
        // Re-check the browser flag at click time — DevTools Offline can lag React state by a tick.
        if (!navigator.onLine) {
          setBrowserOnline(false);
          await queueTap(card, kilometres);
          return;
        }
        // R5-1/R5-4: only trust a fresh snapshot for an accept. Local low-balance falls through to the relay.
        const fresh = snapshotStillFresh(snapshot);
        const cached = fresh ? snapshot?.cards[card.toString()] : undefined;
        if (cached) {
          const started = performance.now();
          const outcome = decideOfflineTap(snapshot!, card, mode, kilometres);
          const ms = Math.max(0, Math.round(performance.now() - started));
          if (outcome.ok && outcome.queued) {
            const local: Receipt = {
              ok: true,
              charged: outcome.charged.toString(),
              discounted: outcome.discounted,
              capped: outcome.charged === 0n,
              capRemaining: (outcome.snapshot.rules.dailyCap - outcome.snapshot.cards[card.toString()].spent).toString(),
              ms,
              settling: true,
            };
            // Paint Approved only after local accept, then settle on Testnet in the background.
            setReceipt(local);
            setSnapshot(outcome.snapshot);
            void saveSnapshot(outcome.snapshot);
            const before = await readBalance(clients, card).catch(() => null);
            try {
              const sent = await deviceTap(clients, device, card, mode, kilometres, nextDeviceSeq());
              const [cfg, spentNow] = await Promise.all([readCfg(clients), readSpentToday(clients, card)]);
              setReceipt({
                ...local,
                settling: false,
                charged: sent.charged.toString(),
                discounted: sent.discounted,
                capRemaining: (cfg.daily_cap > spentNow ? cfg.daily_cap - spentNow : 0n).toString(),
                txHash: sent.hash,
              });
              setSnapshot(null);
            } catch (error) {
              const after = before === null ? null : await readBalance(clients, card).catch(() => null);
              if (before !== null && after !== null && after < before) {
                const [cfg, spentNow] = await Promise.all([readCfg(clients), readSpentToday(clients, card)]);
                setReceipt({
                  ...local,
                  settling: false,
                  charged: (before - after).toString(),
                  capRemaining: (cfg.daily_cap > spentNow ? cfg.daily_cap - spentNow : 0n).toString(),
                });
                setSnapshot(null);
                return;
              }
              // B2-1: never leave a green Approved with an offline warning — queue instead.
              if (looksOffline(error)) {
                setBrowserOnline(false);
                setRelayUnreachable(true);
                await enqueueDecided(card, kilometres, outcome.charged, outcome.discounted, outcome.snapshot, ms);
                return;
              }
              setReceipt({
                ok: false,
                error: presentCapError(explainError(error, "fare")),
                ms,
              });
            }
            return;
          }
          if (outcome.status === TAP_STATUS.Blocked) {
            setReceipt({ ok: false, error: statusLabel(outcome.status), ms });
            return;
          }
          // Low balance / missing / other: fall through to chain after a live lookup.
        }
        const [liveBalance, owner] = await Promise.all([
          readBalance(clients, card).catch(() => null),
          clients.fare.owner_of({ card }).then((row) => row.result ?? null).catch(() => null),
        ]);
        if (liveBalance === 0n && !owner) {
          throw new Error("Card not found. Check the number.");
        }
        const before = liveBalance;
        try {
          const sent = await deviceTap(clients, device, card, mode, kilometres, nextDeviceSeq());
          const [cfg, spentNow] = await Promise.all([readCfg(clients), readSpentToday(clients, card)]);
          setReceipt({
            ok: true,
            charged: sent.charged.toString(),
            discounted: sent.discounted,
            capRemaining: (cfg.daily_cap > spentNow ? cfg.daily_cap - spentNow : 0n).toString(),
            txHash: sent.hash,
          });
          setSnapshot(null);
        } catch (error) {
          // KP-004: a dropped relay can still land the debit. Recover from the balance drop.
          const after = before === null ? null : await readBalance(clients, card).catch(() => null);
          if (before !== null && after !== null && after < before) {
            const [cfg, spentNow] = await Promise.all([readCfg(clients), readSpentToday(clients, card)]);
            setReceipt({
              ok: true,
              charged: (before - after).toString(),
              discounted: false,
              capRemaining: (cfg.daily_cap > spentNow ? cfg.daily_cap - spentNow : 0n).toString(),
            });
            setSnapshot(null);
            return;
          }
          throw error;
        }
      } else if (clients && address) {
        const signer = walletSigner(address, TESTNET_PASSPHRASE);
        const begun = beginWalletTap(walletSeq.current, card);
        walletSeq.current = begun.state;
        setLastSeq(begun.state.last);
        await Promise.all([saveLastSeq(validatorKey, begun.state.last), saveInflightSeq(validatorKey, begun.state.inflight)]);
        const sent = await submitTap(clients, signer, card, mode, kilometres, begun.seq);
        walletSeq.current = finishWalletTap(begun.state, begun.seq);
        await saveInflightSeq(validatorKey, walletSeq.current.inflight);
        const history = await loadHistory(clients, card);
        const event = history.find((entry) => entry.txHash === sent.hash);
        setReceipt({
          ok: true,
          charged: sent.result.charged.toString(),
          discounted: sent.result.discounted || (event?.discounted ?? false),
          duplicate: sent.result.status === TAP_STATUS.Duplicate,
          capped: sent.result.charged === 0n && sent.result.status === TAP_STATUS.Ok,
          capRemaining: capRemaining(history).toString(),
          txHash: sent.hash,
        });
        } else {
        throw new Error("Connect a wallet, or sign with this phone.");
      }
    } catch (error) {
      const card = (() => {
        try {
          return parseCardId(cardText);
        } catch {
          return null;
        }
      })();
      const kilometres = Number(km);
      if (card !== null && Number.isInteger(kilometres) && kilometres >= 0 && looksOffline(error)) {
        setBrowserOnline(false);
        setRelayUnreachable(true);
        if (snapshot) {
          try {
            await queueTap(card, kilometres);
            return;
          } catch (queueError) {
            setReceipt({ ok: false, error: presentCapError(explainError(queueError, "fare")) });
            return;
          }
        }
        setReceipt({
          ok: false,
          error: "This browser is offline. Tick Work offline to queue taps after you save a snapshot online, or go online and try again.",
        });
        return;
      }
      setReceipt({ ok: false, error: presentCapError(explainError(error, "fare")) });
    } finally {
      setBusy(false);
    }
  }

  async function sendBatch(rows: ReplayRow[]): Promise<{ hash: string; results: TapBatchOutput[] }> {
    if (useDevice) {
      if (!clients?.config.gateway || !device) throw new Error("The KwanPass relay is not configured, or this phone is still getting ready.");
      return deviceTapBatch(clients, device, rows);
    }
    if (!clients || !address) throw new Error("Connect a wallet, or sign with this phone.");
    const signer = walletSigner(address, TESTNET_PASSPHRASE);
    const sent = await submitTapBatch(clients, signer, rows);
    return { hash: sent.hash, results: sent.result };
  }

  async function syncBatch() {
    if (syncing.current || workOfflineRef.current || !navigator.onLine) return;
    const waiting = outboxRef.current.filter((item) => item.state === "pending").sort((a, b) => (a.clientSeq < b.clientSeq ? -1 : 1));
    if (waiting.length === 0) return;
    syncing.current = true;
    setBusy(true);
    setSyncBad(null);
    setSyncNote(null);
    setReplayLines([]);
    try {
      let current = outboxRef.current;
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
        current = applyBatchResults(current, sent.results, sent.hash).filter((row) => row.state === "pending");
        submitted.push(...rows);
        setOutbox(current);
        await saveOutbox(current);
      }
      setLastBatch(submitted);
      await saveLastBatch(submitted);
      setSyncHash(lastHash);
      const note = `Synced ${submitted.length} taps${chargedCount ? `, ${chargedCount} charged` : ""}.`;
      setSyncNote(note);
      // B4-4: keep a visible toast for at least 5 seconds (not buried under More).
      if (syncToastTimer.current) window.clearTimeout(syncToastTimer.current);
      setSyncToast(`Synced ${submitted.length} taps`);
      syncToastTimer.current = window.setTimeout(() => {
        setSyncToast(null);
        syncToastTimer.current = null;
      }, 5_000);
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

  const chargeReady = presented && !busy && !(needsRegistration && !effectiveOffline);
  const fareNow = mode === 1 ? busFare : trainFare;
  const enrolOpen = Boolean(devStatus?.enrolmentOpen);
  const enrolClosed = needsRegistration && !enrolOpen;

  return (
    <Shell
      crumbs={false}
      role="Validator"
      title={setup ? "Phone setup" : mode === 1 ? "Bus tap" : "Train tap"}
      lede={setup
        ? (enrolOpen
          ? "Enrol this phone once so it can sign bus and train taps."
          : "Public enrol is closed on this deployment. An operator must add this phone key.")
        : "Charge a bus or train fare. If the signal drops, this phone holds the tap until the network is back."}
      actions={
        <button className="icon-button" type="button" aria-pressed={sound} aria-label={sound ? "Turn tap sound off" : "Turn tap sound on"} onClick={toggleSound}>
          {sound ? <Volume2 size={20} aria-hidden="true" /> : <VolumeX size={20} aria-hidden="true" />}
        </button>
      }
    >
      {configError ? <Banner kind="bad">{configError}</Banner> : null}
      {syncToast ? (
        <p className="banner ok" role="status" data-testid="sync-toast" aria-live="polite">
          {syncToast}
        </p>
      ) : null}
      <div className="validator-desk">
        <div className="tap-status" data-testid="link-row">
          <p className={`pill ${effectiveOffline ? "off" : "on"}`} data-testid="link-state">
            {effectiveOffline ? "Offline" : "Online"}
            {browserOnline ? "" : " · this browser has no network"}
          </p>
          <p className="queue-count" data-testid="outbox-count">{pending.length} pending</p>
        </div>
        {setup ? (
          <section className="panel stack" aria-labelledby="reg-title" data-testid="register-panel">
            <h2 id="reg-title">{enrolOpen ? "Enrol this phone" : "Hand this key to an operator"}</h2>
            <p>
              {!devStatus
                ? "Checking whether this phone can charge taps."
                : devStatus.registered && !devStatus.active
                  ? "An operator switched this phone off. Ask them to turn it back on from Cards."
                  : devStatus.ready
                    ? "This phone is enrolled and can charge taps."
                    : enrolOpen
                      ? "One enrol on Testnet. After that, Charge tap works on the bus screen."
                      : "Copying the key is not enrol. Charge tap stays off until an operator registers this address."}
            </p>
            <p className="hint">
              Phone key{" "}
              <code translate="no" data-testid="device-address">{device ? `${device.address.slice(0, 6)}…${device.address.slice(-6)}` : "Loading"}</code>
            </p>
            {devStatus?.enrolmentOpen && !(devStatus.registered && !devStatus.active) ? (
              <button className="button xl wide" type="button" data-testid="register-phone" disabled={enrolBusy} onClick={() => void registerPhone()}>
                {enrolBusy ? "Enrolling this phone…" : "Enrol this phone"}
              </button>
            ) : (
              <button
                className="button xl wide"
                type="button"
                data-testid="copy-device"
                onClick={() => {
                  if (device) void navigator.clipboard?.writeText(device.address).then(() => setCopied(true)).catch(() => undefined);
                }}
              >
                {copied ? "Copied — send that key to an operator" : "Copy the phone key"}
              </button>
            )}
            {enrolBusy ? <p className="banner ok" role="status">Enrolling on Stellar Testnet. This takes about 10 seconds.</p> : null}
            {enrolError ? <p className="banner bad" role="alert">{enrolError}</p> : null}
            <Link className="button secondary wide" to="/validator">Back to the tap screen</Link>
          </section>
        ) : (
          <>
            <div className="enrol-slot" data-testid="enrol-slot">
              {devStatus === null ? (
                <span className="skeleton-line" />
              ) : needsRegistration ? (
                enrolOpen ? (
                  <Link className="button wide" to="/validator/setup" data-testid="open-enrol">Enrol this phone</Link>
                ) : (
                  <Banner kind="warn">
                    This phone is not enrolled, and public enrol is closed.{" "}
                    <Link to="/validator/setup">Copy the phone key</Link> and send it to an operator.
                  </Banner>
                )
              ) : (
                <span className="hint">This phone can charge.</span>
              )}
            </div>
            <div className="segment big" role="group" aria-label="Mode">
              <button type="button" data-testid="mode-bus" aria-pressed={mode === 1} onClick={() => setMode(1)}>
                <Glyph kind="bus" />
                <span>Bus<small>{formatMoney(busFare)}</small></span>
              </button>
              <button type="button" data-testid="mode-train" aria-pressed={mode === 2} onClick={() => setMode(2)}>
                <Glyph kind="train" />
                <span>Train<small>{formatMoney(trainFare)}</small></span>
              </button>
            </div>
            <p className="hint fare-hint">A train within an hour of a bus on this card is {formatMoney(quoteTrainFare(trainFare, ECONOMICS.discountBps, true))}.</p>
            <div className="segment thirds" role="group" aria-label="How the card is shown">
              <button type="button" data-testid="present-tap" aria-pressed={present === "tap"} onClick={() => setPresent("tap")}>Tap the card</button>
              <button type="button" data-testid="present-scan" aria-pressed={present === "scan"} onClick={() => setPresent("scan")}>Scan code</button>
              <button type="button" data-testid="present-type" aria-pressed={present === "type"} onClick={() => setPresent("type")}>Type number</button>
            </div>
            {present === "type" ? (
              <>
                <label>
                  Card number
                  <input
                    data-testid="card-manual"
                    inputMode="numeric"
                    value={cardText}
                    onChange={(event) => { setCardText(event.target.value); setPresented(false); }}
                    onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); presentTypedCard(); } }}
                  />
                </label>
                <button className="button wide" type="button" data-testid="present-typed-card" onClick={presentTypedCard}>
                  Use this number
                </button>
                <button className="button secondary wide" type="button" data-testid="present-browser-card" onClick={presentBrowserCard}>
                  Use the card on this phone
                </button>
              </>
            ) : null}
            {present === "scan" ? <Scanner onResult={applyScan} /> : null}
            {present === "tap" && clients?.config.gateway ? (
              <NfcTapPanel clients={clients} mode={mode} km={Number(km) || 0} cardText={cardText} presented={presented} onCard={(value) => { setCardText(value); setPresented(true); }} ready={devStatus ? devStatus.ready : null} />
            ) : null}
            {present === "tap" && !clients?.config.gateway ? (
              <p className="hint">The card reader needs the KwanPass relay. Scan the code or type the number instead.</p>
            ) : null}
            {present !== "type" && cardText.trim() ? <p className="card-readout" translate="no">Card {cardText}</p> : null}
            <div className="action-bar">
              <p className="charge-note" id="charge-note">
                {needsRegistration && !effectiveOffline
                  ? (enrolClosed
                    ? "Charge tap stays off until an operator enrols this phone."
                    : "Enrol this phone once before charging.")
                  : presented
                    ? `Ready to charge ${formatMoney(fareNow)}.`
                    : present === "type"
                      ? "Type a card number, then Use this number."
                      : "Tap the card, scan its code, or use the card on this phone."}
              </p>
              <button
                className={`button xl wide charge-go${busy ? " is-sending" : ""}${chargeReady ? " is-ready" : " is-waiting"}`}
                type="button"
                data-testid="tap-submit"
                data-state={busy ? "sending" : chargeReady ? "ready" : "waiting"}
                aria-describedby="charge-note"
                disabled={!chargeReady}
                onClick={() => { primeAudio(); void tap(); }}
              >
                {busy
                  ? (chargingSlow ? "Sending the tap…" : "Tap sent…")
                  : effectiveOffline
                    ? "Queue tap"
                    : "Charge tap"}
              </button>
            </div>
            {busy && !receipt ? <p className="banner ok" role="status">Tap sent. Waiting for confirmation.</p> : null}
          </>
        )}
        {receipt ? (
          <SheetFrame open={sheet} onClose={() => setSheet(false)} labelledBy="receipt-title">
            <article className={`receipt tap-result ${receipt.ok ? (receipt.queued ? "queued warn" : "ok") : isCapMessage(receipt.error) ? "capped" : "bad"}`} data-testid="receipt">
              <div className={`stamp ${receipt.ok ? (receipt.queued ? "warn" : "ok") : "bad"}`} aria-hidden="true">
                {receipt.ok && !receipt.queued ? (
                  <svg className="check-svg" viewBox="0 0 72 72">
                    <circle cx="36" cy="36" r="28" />
                    <path d="M22 37 l10 10 18-22" />
                  </svg>
                ) : receipt.queued ? "…" : "!"}
              </div>
              <h2 id="receipt-title">{receipt.ok ? (receipt.queued ? (receipt.capped ? "Free ride queued" : "Saved offline") : receipt.duplicate ? "Already charged" : receipt.capped ? "Free ride" : receipt.settling || !receipt.txHash ? "Approved" : "Fare charged") : isCapMessage(receipt.error) ? "Daily cap reached" : "Tap rejected"}</h2>
              {receipt.ok ? (
                <p className="tap-fare" aria-hidden="true">{formatMoney(BigInt(receipt.charged ?? "0"))}</p>
              ) : null}
              {receipt.ok ? (
                <dl>
                  <dt>Fare</dt>
                  <dd data-testid="receipt-fare">{formatMoney(BigInt(receipt.charged ?? "0"))}</dd>
                  {receipt.capped ? <p className="hint" data-testid="receipt-capped">{receipt.charged === "0" ? "The daily cap is full, so this ride is free." : "The daily cap reduced this fare."}</p> : null}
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
                <Banner kind={isCapMessage(receipt.error) ? "warn" : "bad"}>{receipt.error}</Banner>
              )}
              {receipt.settling ? <p className="hint" data-testid="settling-note">Approved, settling on Testnet…</p> : null}
              {receipt.ok && receipt.error && !receipt.settling ? <Banner kind="warn">{receipt.error}</Banner> : null}
              {receipt.queued ? <p className="hint">Held on this phone until the signal is back. The fare was priced here.</p> : null}
              {receipt.txHash ? <TxLink hash={receipt.txHash} /> : null}
            </article>
          </SheetFrame>
        ) : null}
        {!setup ? (
          <details className="fold">
            <summary data-testid="more-tools">More on this phone</summary>
            <label className="check">
              <input
                data-testid="offline-toggle"
                type="checkbox"
                checked={workOffline}
                onChange={(event) => setWorkOffline(event.target.checked)}
              />
              Work offline
            </label>
            <p className="hint">
              {browserOnline
                ? "Tick Work offline to queue taps on this phone. They send together when you untick it and the network is back."
                : "This browser has no network. Taps queue here until it is back. If Charge still shows, tick Work offline."}
            </p>
            <label>
              Kilometres
              <input data-testid="km" inputMode="numeric" value={km} onChange={(event) => setKm(event.target.value)} />
            </label>
            <p className="hint">Bus and train fares stay the same. The distance is only stored on the tap.</p>
            <section className="stack" aria-labelledby="waiting-title">
              <h2 id="waiting-title">Waiting taps</h2>
              {pending.length === 0 ? (
                <div className="empty">
                  <p>No taps waiting on this phone.</p>
                  <p className="hint">Offline taps stay here, then send together when the network is back.</p>
                </div>
              ) : null}
              <ul className="history" data-testid="outbox-list">
                {pending.map((item) => (
                  <li key={item.clientSeq.toString()}>
                    <span>#{item.clientSeq.toString()} · card {item.card.toString()} · {item.mode === 2 ? "Train" : "Bus"}</span>
                    <strong>Pending</strong>
                    <span className="hint">{formatMoney(item.charged ?? 0n)}{item.discounted ? " · discount" : ""}</span>
                  </li>
                ))}
              </ul>
              <button className={`button wide ${pending.length > 0 ? "xl" : "secondary"}`} type="button" data-testid="sync-batch" disabled={busy || effectiveOffline || pending.length === 0} onClick={() => void syncBatch()}>
                Send waiting taps
              </button>
              <button className="button secondary wide" type="button" data-testid="resync-batch" disabled={busy || effectiveOffline || lastBatch.length === 0} onClick={() => void replayBatch()}>
                Send the last taps again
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
            <section className="stack" aria-labelledby="saved-cards-title">
              <h2 id="saved-cards-title">Cards saved for offline</h2>
              <p className="hint">Save balances while you still have signal, so a later tap can still show a fare.</p>
              <label>
                Card numbers
                <input data-testid="snapshot-cards" value={cacheText} onChange={(event) => setCacheText(event.target.value)} />
              </label>
              <button className="button secondary wide" type="button" data-testid="snapshot-refresh" disabled={busy || effectiveOffline} onClick={() => void refreshSnapshot()}>
                {busy ? "Saving…" : "Save these cards"}
              </button>
              <p className="hint" data-testid="snapshot-time">
                {fetched
                  ? `Saved ${fetched.toLocaleString()} · ${Object.keys(snapshot?.cards ?? {}).length} cards`
                  : "No offline cards saved yet."}
              </p>
            </section>
            <section className="stack" aria-labelledby="signing-title">
              <h2 id="signing-title">Who signs the tap</h2>
              <label className="check">
                <input type="checkbox" checked={useDevice} onChange={(event) => setUseDevice(event.target.checked)} />
                This phone signs the tap
              </label>
              <p className="hint">Leave this on. Turn it off only if you sign with a connected wallet. KwanPass pays the network fee.</p>
              <button className="button secondary wide" type="button" onClick={connect}>
                {address ? `Wallet ${address.slice(0, 4)}…${address.slice(-4)}` : "Connect wallet"}
              </button>
            </section>
          </details>
        ) : null}
      </div>
    </Shell>
  );
}
