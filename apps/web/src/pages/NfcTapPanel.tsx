import { useEffect, useRef, useState } from "react";
import { explainError, formatGhs, parseCardId, presentationOf, sponsoredInvoke, type KwanpassClients } from "@kwanpass/clients";
import { loadOrCreateDeviceKey, nextDeviceSeq, type DeviceKey } from "../device-key";
import { relayEndpoint } from "../gateway";
import { nfcSupported, watchCards } from "../nfc";
import { Banner, TxLink } from "./Shell";

interface TapOutcome {
  ok: boolean;
  card?: string;
  charged?: string;
  discounted?: boolean;
  duplicate?: boolean;
  hash?: string;
  error?: string;
  seq?: string;
}

/**
 * Stellar-native validator: the phone's own device key signs tap_seq, the
 * KwanPass relay (OpenZeppelin Channels) pays the fee. Cards are read with Web
 * NFC on Android Chrome; the QR scanner or typed number is the fallback.
 * A retry after a lost response reuses the same client_seq, so it can never charge twice.
 */
export function NfcTapPanel({ clients, mode, km, cardText, presented, onCard, ready = null }: { clients: KwanpassClients; mode: 1 | 2; km: number; cardText: string; presented: boolean; onCard: (card: string) => void; ready?: boolean | null }) {
  const [device, setDevice] = useState<DeviceKey | null>(null);
  const [checked, setChecked] = useState<"checking" | "yes" | "no">("checking");
  // The Validate page checks the device (registered + ledger account) and passes the answer down.
  const registered: "checking" | "yes" | "no" = ready === null ? checked : ready ? "yes" : "no";
  const setRegistered = setChecked;
  const [listening, setListening] = useState(false);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<TapOutcome | null>(null);
  const [nfcNote, setNfcNote] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const retry = useRef<{ card: bigint; seq: bigint } | null>(null);

  useEffect(() => {
    let stop = false;
    void loadOrCreateDeviceKey(clients.config.networkPassphrase).then(async (key) => {
      if (stop) return;
      setDevice(key);
      try {
        const reg = await clients.fare.validator({ validator: key.address });
        if (!stop) setRegistered(reg.result.active ? "yes" : "no");
      } catch {
        if (!stop) setRegistered("no");
      }
    });
    return () => {
      stop = true;
      abort.current?.abort();
    };
  }, [clients]);

  async function charge(card: bigint, seq: bigint) {
    if (!device) return;
    setBusy(true);
    setOutcome(null);
    retry.current = { card, seq };
    try {
      const { nativeToScVal, scValToNative } = await import("@stellar/stellar-sdk");
      const sent = await sponsoredInvoke({
        rpcUrl: clients.config.rpcUrl,
        networkPassphrase: clients.config.networkPassphrase,
        simSource: clients.config.gateway!.simSource,
        relayUrl: relayEndpoint(clients),
        contractId: clients.config.contracts.fareEngine,
        method: "tap_seq",
        args: [
          nativeToScVal(device.address, { type: "address" }),
          nativeToScVal(card, { type: "u64" }),
          nativeToScVal(mode, { type: "u32" }),
          nativeToScVal(km, { type: "u32" }),
          nativeToScVal(seq, { type: "u64" }),
        ],
        signers: { [device.address]: device.sign },
      });
      const result = (sent.retval ? scValToNative(sent.retval) : {}) as { charged?: bigint; discounted?: boolean; status?: unknown };
      const status = Array.isArray(result.status) ? String(result.status[0]) : String(result.status ?? "");
      retry.current = null;
      setOutcome({
        ok: true,
        card: card.toString(),
        charged: formatGhs(BigInt(result.charged ?? 0n)),
        discounted: Boolean(result.discounted),
        duplicate: status === "1" || status === "Duplicate",
        hash: sent.hash,
        seq: seq.toString(),
      });
      navigator.vibrate?.(40);
    } catch (error) {
      setOutcome({ ok: false, card: card.toString(), error: explainError(error, "fare"), seq: seq.toString() });
      navigator.vibrate?.([90, 70, 140]);
    } finally {
      setBusy(false);
    }
  }

  function tapCard(text: string) {
    const found = presentationOf(text);
    if (found) {
      onCard(found.card.toString());
      void charge(found.card, nextDeviceSeq());
      return;
    }
    if (presented && /^\d+$/.test(text.trim())) {
      try {
        const card = parseCardId(text);
        onCard(card.toString());
        void charge(card, nextDeviceSeq());
      } catch (error) {
        setOutcome({ ok: false, error: error instanceof Error ? error.message : "Unreadable card." });
      }
      return;
    }
    setOutcome({ ok: false, error: "Present the card with NFC or its QR. A typed number is not charged." });
  }

  async function toggleNfc() {
    if (listening) {
      abort.current?.abort();
      setListening(false);
      return;
    }
    const controller = new AbortController();
    abort.current = controller;
    try {
      await watchCards((text) => tapCard(text), (message) => setNfcNote(message), controller.signal);
      setListening(true);
      setNfcNote("Ready. Hold a KwanPass card to the back of this phone.");
    } catch (error) {
      setNfcNote(error instanceof Error ? error.message : "NFC did not start.");
    }
  }

  return (
    <section className="panel stack" aria-labelledby="nfc-title" data-testid="nfc-panel">
      <h2 id="nfc-title">Tap with this phone</h2>
      <p className="hint">
        This phone signs taps with its own device key and pays no network fee: the KwanPass relay sponsors it.
        {device ? <> Device <code>{device.address.slice(0, 6)}…{device.address.slice(-4)}</code>.</> : null}
      </p>
      {registered === "no" && device ? (
        <Banner kind="warn">
          This phone isn&apos;t a registered validator yet. Use Register this phone at the top of this page, then NFC and taps switch on.
        </Banner>
      ) : null}
      {nfcSupported() ? (
        <button className={`button xl wide${listening ? " secondary" : ""}`} type="button" data-testid="nfc-toggle" disabled={registered !== "yes"} onClick={() => void toggleNfc()}>
          {listening ? "Stop NFC reader" : "Start NFC reader"}
        </button>
      ) : (
        <p className="hint">NFC needs Chrome on Android. Scan the QR on the rider&apos;s phone instead.</p>
      )}
      {nfcNote ? <p className="hint" role="status">{nfcNote}</p> : null}
      <button className="button wide" type="button" data-testid="sponsored-tap" disabled={busy || registered !== "yes" || !presented} onClick={() => tapCard(cardText)}>
        {busy ? "Charging…" : `Charge card ${cardText || "…"} (sponsored)`}
      </button>
      {outcome?.ok ? (
        <Banner kind="ok">
          {outcome.duplicate ? "Already charged for this tap, nothing taken twice." : `Charged GHS ${outcome.charged}${outcome.discounted ? " with the bus→train discount" : ""} on card ${outcome.card}.`}{" "}
          {outcome.hash ? <TxLink hash={outcome.hash} /> : null}
        </Banner>
      ) : null}
      {outcome && !outcome.ok ? (
        <>
          <Banner kind="bad">{outcome.error}</Banner>
          {retry.current ? (
            <button className="button secondary wide" type="button" disabled={busy} onClick={() => retry.current && void charge(retry.current.card, retry.current.seq)}>
              Retry the same tap (seq {outcome.seq})
            </button>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
