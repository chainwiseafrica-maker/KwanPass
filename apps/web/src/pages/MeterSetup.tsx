import { useEffect, useState } from "react";
import { decodeCardTag, parseCardId, presentationOf, type KwanpassClients } from "@kwanpass/clients";
import { loadOrCreateDeviceKey, type DeviceKey } from "../device-key";
import { enrolValidator, validatorStatus, type ValidatorStatus } from "../gateway";
import { nfcSupported, watchCards } from "../nfc";
import { canGoOnline } from "../kyc";
import { shortAddress } from "../onboarding";
import { Banner } from "./Shell";
import { Scanner } from "./Scanner";

/**
 * Registers this phone the same way a validator phone is registered, then
 * checks that NFC or the camera can read a card. Copy stays off the words
 * the rider and driver screens are not allowed to use.
 */
export function MeterSetup({ clients, onReady }: { clients: KwanpassClients | null; onReady: () => void }) {
  const [device, setDevice] = useState<DeviceKey | null>(null);
  const [status, setStatus] = useState<ValidatorStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [checked, setChecked] = useState(false);
  const [bad, setBad] = useState<string | null>(null);
  const [cardText, setCardText] = useState("");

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
    if (!clients?.config.gateway || !device) return;
    let stop = false;
    void validatorStatus(clients, device.address)
      .then((next) => {
        if (!stop) setStatus(next);
      })
      .catch(() => undefined);
    return () => {
      stop = true;
    };
  }, [clients, device]);

  const registered = Boolean(status?.ready);
  // Until status loads, assume enrol is open so the Register control still paints in tests and first paint.
  const enrolOpen = status ? Boolean(status.enrolmentOpen) : true;

  async function registerPhone() {
    if (!clients || !device) return;
    setBusy(true);
    setBad(null);
    try {
      await enrolValidator(clients, device.address);
      setStatus(await validatorStatus(clients, device.address));
    } catch (error) {
      setBad(error instanceof Error ? error.message : "This phone could not be registered.");
    } finally {
      setBusy(false);
    }
  }

  async function copyPhoneCode() {
    if (!device) return;
    try {
      await navigator.clipboard.writeText(device.address);
      setBad(null);
    } catch {
      setBad("Copy the phone code by hand and give it to an operator.");
    }
  }

  function acceptRead(text: string) {
    if (presentationOf(text)) {
      setChecked(true);
      setBad(null);
      return;
    }
    try {
      decodeCardTag(text);
      setChecked(true);
      setBad(null);
    } catch {
      try {
        parseCardId(text.trim());
        setChecked(true);
        setBad(null);
      } catch {
        setBad("That is not a KwanPass card. Try the card again.");
      }
    }
  }

  function useTypedNumber() {
    try {
      parseCardId(cardText.trim());
      setChecked(true);
      setBad(null);
    } catch {
      setBad("Type a card number, then Use this number.");
    }
  }

  async function readNfc() {
    const controller = new AbortController();
    try {
      await watchCards((text) => {
        acceptRead(text);
        controller.abort();
      }, (message) => setBad(message), controller.signal);
    } catch (error) {
      setBad(error instanceof Error ? error.message : "The card could not be read.");
    }
  }

  const online = canGoOnline();

  return (
    <div className="stack" data-testid="meter-setup">
      {!checked ? (
        <>
          <p>This phone becomes the meter. Register it, then read a card with the phone or the camera to confirm.</p>
          {device ? <p className="hint">Phone code <span translate="no">{shortAddress(device.address)}</span></p> : <p className="hint">Preparing this phone…</p>}
          {!registered && enrolOpen ? (
            <button className="button xl wide" type="button" data-testid="register-meter" disabled={!clients || !device || busy} onClick={() => void registerPhone()}>
              {busy ? "Registering this phone…" : "Register this phone"}
            </button>
          ) : null}
          {!registered && status && !enrolOpen ? (
            <>
              <p className="banner warn" role="status">Public enrol is closed. Copy this phone code for an operator, or confirm a card number below to open the meter with your passkey.</p>
              <button className="button secondary wide" type="button" data-testid="copy-meter-key" disabled={!device} onClick={() => void copyPhoneCode()}>
                Copy phone code
              </button>
            </>
          ) : null}
          {registered || (status && !enrolOpen) ? (
            <>
              {registered && nfcSupported() ? (
                <button className="button xl wide" type="button" data-testid="read-card" onClick={() => void readNfc()}>
                  Read a card
                </button>
              ) : (
                <Scanner onResult={acceptRead} variant="primary" />
              )}
              <label>
                Card number
                <input
                  data-testid="meter-card-manual"
                  inputMode="numeric"
                  value={cardText}
                  onChange={(event) => setCardText(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      useTypedNumber();
                    }
                  }}
                />
              </label>
              <button className="button secondary wide" type="button" data-testid="meter-use-number" onClick={useTypedNumber}>
                Use this number
              </button>
              <p className="hint">No camera? Type any rider card number to confirm this phone can take fares.</p>
            </>
          ) : null}
        </>
      ) : (
        <>
          <p data-testid="meter-ready">
            {online
              ? "Ready to take fares. You can go online and collect fares."
              : "This phone can read a card. You can take fares once your identity check is confirmed. The meter stays off until then."}
          </p>
          <button className="button xl wide" type="button" data-testid="meter-continue" onClick={onReady}>
            {online ? "Ready to take fares" : "Open the meter"}
          </button>
        </>
      )}
      {bad ? <Banner kind="bad">{bad}</Banner> : null}
    </div>
  );
}
