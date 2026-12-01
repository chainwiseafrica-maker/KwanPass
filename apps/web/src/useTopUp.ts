import { useEffect, useRef, useState } from "react";
import { parseGhs, type KwanpassClients } from "@kwanpass/clients";
import { startTopUp, topUpStatus } from "./gateway";
import {
  clearPendingTopUp,
  confirmedCredit,
  loadPendingTopUp,
  savePendingTopUp,
  topUpKey,
  type CreditReceipt,
  type PendingTopUp,
} from "./topup";

export function useTopUp(clients: KwanpassClients | null, card: string | null) {
  const key = clients && card
    ? topUpKey(clients.config.networkPassphrase, clients.config.contracts.fareEngine, card)
    : null;
  const [session, setSession] = useState<{ key: string; pending: PendingTopUp } | null>(null);
  const [completed, setCompleted] = useState<{ key: string; credit: CreditReceipt } | null>(null);
  const [stage, setStage] = useState<"paying" | "anchor" | "crediting">("paying");
  const [busy, setBusy] = useState(false);
  const starting = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [creditWait, setCreditWait] = useState(0);
  const pending = session?.key === key ? session.pending : null;
  const credit = completed?.key === key ? completed.credit : null;

  useEffect(() => {
    if (!key) return;
    const saved = loadPendingTopUp(key);
    setSession(saved && saved.card === card ? { key, pending: saved } : null);
    setError(null);
  }, [key, card]);

  useEffect(() => {
    if (!clients || !key || !pending) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    let waits = 0;
    setCreditWait(0);
    const poll = async () => {
      try {
        const status = await topUpStatus(clients, pending.id);
        if (stopped) return;
        if (["error", "expired", "failed"].includes(status.status)) {
          clearPendingTopUp(key);
          setSession(null);
          setError(`The payment did not complete. Support reference: ${pending.id}.`);
          return;
        }
        const nextStage =
          status.status === "completed"
            ? "crediting"
            : ["pending_stellar", "pending_anchor"].includes(status.status)
              ? "anchor"
              : "paying";
        setStage(nextStage);
        if (nextStage === "crediting") {
          waits += 1;
          setCreditWait(waits);
        }
        const receipt = confirmedCredit(pending, status);
        if (receipt) {
          clearPendingTopUp(key);
          setSession(null);
          setCompleted({ key, credit: receipt });
          setError(null);
          setCreditWait(0);
          return;
        }
      } catch {
        // Keep the payment reference and retry after a network blip.
      }
      if (!stopped) timer = setTimeout(() => void poll(), 3000);
    };
    void poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [clients, key, pending]);

  useEffect(() => {
    if (!key) return;
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; state?: string; message?: string } | null;
      if (!data || data.type !== "kwanpass:sep24") return;
      if (data.state === "failed") {
        clearPendingTopUp(key);
        setSession(null);
        setCreditWait(0);
        setStage("paying");
        setError(typeof data.message === "string" && data.message.trim() ? data.message : "The payment did not go through.");
        return;
      }
      if (data.state === "completed") {
        setStage("crediting");
        setError(null);
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [key]);

  function dismiss() {
    if (!key) return;
    clearPendingTopUp(key);
    setSession(null);
    setCreditWait(0);
    setStage("paying");
    setError(null);
  }

  async function start(amount: string): Promise<boolean> {
    if (!clients || !key || !card || starting.current) return false;
    setError(null);
    if (pending || loadPendingTopUp(key)) {
      const saved = loadPendingTopUp(key);
      if (saved) setSession({ key, pending: saved });
      setError("A payment is already open for this card. Reopen it below.");
      return false;
    }
    if (parseGhs(amount) <= 0n) {
      setError("Enter an amount greater than zero.");
      return false;
    }
    starting.current = true;
    setBusy(true);
    setCompleted(null);
    const popup = window.open("about:blank", "kwanpass-topup", "popup=yes,width=560,height=900");
    try {
      const result = await startTopUp(clients, BigInt(card), amount);
      const next = { ...result, card, amount };
      setSession({ key, pending: next });
      setStage("paying");
      try {
        savePendingTopUp(key, next);
      } catch {
        setError("This browser cannot save payment progress. Keep this page open and note the support reference.");
      }
      if (popup) popup.location.href = result.url;
      return true;
    } catch (error) {
      popup?.close();
      setError(error instanceof Error ? error.message : "The payment could not be opened.");
      throw error;
    } finally {
      starting.current = false;
      setBusy(false);
    }
  }

  return { pending, credit, busy, error, stage, creditWait, start, dismiss };
}
