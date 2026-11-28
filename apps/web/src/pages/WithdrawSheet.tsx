import { useState } from "react";
import { formatGhs, parseGhs } from "@kwanpass/clients";
import { formatMoney } from "../display";
import { useDialog } from "../feedback";
import { Banner, TxLink } from "./Shell";

export interface WithdrawDone {
  amount: bigint;
  hash: string;
}

/**
 * Move some or all of the pending balance to the driver's own wallet.
 * "All" calls the contract's withdraw. A typed amount calls withdraw_amount, which leaves the rest pending.
 * The wallet that signs is the one that receives the money.
 */
export function WithdrawSheet({
  pending,
  address,
  onConnect,
  onWithdraw,
  onClose,
  partial = true,
  passkey = false,
}: {
  /** The signer is a passkey wallet: the relay pays the fee and the passkey confirms. */
  passkey?: boolean;
  /** false on Settlement deployments without withdraw_amount: only "Withdraw all" is offered. */
  partial?: boolean;
  pending: bigint;
  address: string | null;
  onConnect: () => Promise<void>;
  onWithdraw: (amount: bigint | "all") => Promise<WithdrawDone>;
  onClose: () => void;
}) {
  const ref = useDialog(true, onClose);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [bad, setBad] = useState<string | null>(null);
  const [done, setDone] = useState<WithdrawDone | null>(null);

  const half = pending / 2n;
  let typed: bigint | null = null;
  let typedError: string | null = null;
  if (text.trim() !== "") {
    try {
      typed = parseGhs(text);
      if (typed <= 0n) typedError = "Enter an amount above zero.";
      else if (typed > pending) typedError = `You can withdraw up to ${formatMoney(pending)}.`;
    } catch (error) {
      typedError = error instanceof Error ? error.message : "Enter an amount like 5.00";
    }
  }

  async function run(amount: bigint | "all") {
    setBusy(true);
    setBad(null);
    try {
      setDone(await onWithdraw(amount));
    } catch (error) {
      setBad(error instanceof Error ? error.message : "The withdraw did not go through.");
    } finally {
      setBusy(false);
    }
  }

  async function connect() {
    setBusy(true);
    setBad(null);
    try {
      await onConnect();
    } catch (error) {
      setBad(error instanceof Error ? error.message : "The wallet did not connect.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" className="sheet-scrim" aria-label="Dismiss" onClick={onClose} />
      <div className="sheet withdraw-sheet" ref={ref} role="dialog" aria-modal="true" aria-labelledby="withdraw-title">
        {done ? (
          <article className="receipt ok" data-testid="withdraw-done">
            <div className="stamp ok" aria-hidden="true">
              <svg className="check-svg" viewBox="0 0 72 72"><circle cx="36" cy="36" r="28" /><path d="M22 37 l10 10 18-22" /></svg>
            </div>
            <h2 id="withdraw-title">Withdrew {formatMoney(done.amount)}</h2>
            <dl>
              <dt>Sent to</dt>
              <dd>{address ? `${address.slice(0, 4)}…${address.slice(-4)}` : "Your wallet"}</dd>
              <dt>Still pending</dt>
              <dd>{formatMoney(pending > done.amount ? pending - done.amount : 0n)}</dd>
            </dl>
            <TxLink hash={done.hash} />
          </article>
        ) : (
          <div className="stack">
            <h2 id="withdraw-title">Withdraw earnings</h2>
            <p className="withdraw-pending">
              <span className="hint">Pending</span>
              <strong data-testid="withdraw-pending">{formatMoney(pending)}</strong>
            </p>
            {address === null ? (
              <>
                <p className="hint">Withdrawing moves KGHS to a wallet you control, so the money is yours the moment it lands. Sign in with your passkey to confirm it.</p>
                <button className="button xl wide" type="button" data-sheet-focus disabled={busy} onClick={() => void connect()}>
                  {busy ? "Waiting for your passkey…" : "Sign in with passkey"}
                </button>
              </>
            ) : pending <= 0n ? (
              <Banner kind="warn">There is nothing to withdraw yet. Earnings appear here after a taxi trip is paid.</Banner>
            ) : (
              !partial ? (
              <>
                <button className="button xl wide" type="button" data-sheet-focus data-testid="withdraw-confirm" disabled={busy} onClick={() => void run("all")}>
                  {busy ? "Waiting for the network…" : `Withdraw all ${formatMoney(pending)}`}
                </button>
                <p className="hint">This network's Settlement contract only supports withdrawing the full balance.</p>
              </>
              ) : (
              <>
                <div className="chips" role="group" aria-label="Quick amounts">
                  <button type="button" className="chip-filter" aria-pressed={false} disabled={busy} onClick={() => setText(formatGhs(half))}>Half · {formatMoney(half)}</button>
                </div>
                <label>
                  Amount in GHS
                  <input data-testid="withdraw-amount" inputMode="decimal" placeholder={formatGhs(pending)} value={text} onChange={(event) => setText(event.target.value)} aria-invalid={typedError !== null} aria-describedby={typedError ? "withdraw-error" : undefined} />
                </label>
                {typedError ? <p id="withdraw-error" className="field-error" role="alert">{typedError}</p> : null}
                <button className="button xl wide" type="button" data-sheet-focus data-testid="withdraw-confirm" disabled={busy || typedError !== null} onClick={() => void run(typed === null || typed === pending ? "all" : typed)}>
                  {busy ? (passkey ? "Confirm with your passkey…" : "Waiting for the network…") : typed === null ? `Withdraw all ${formatMoney(pending)}` : `Withdraw ${formatMoney(typed)}`}
                </button>
                <p className="hint">
                  Sent to {address.slice(0, 4)}…{address.slice(-4)}.{" "}
                  {passkey ? "You confirm with your passkey. KwanPass pays the network fee." : "The network fee is paid by that wallet."}
                </p>
              </>
              )
            )}
            {bad ? <Banner kind="bad">{bad}</Banner> : null}
          </div>
        )}
        <button className="button secondary wide" type="button" data-sheet-focus={done ? true : undefined} onClick={onClose}>
          {done ? "Done" : "Cancel"}
        </button>
      </div>
    </>
  );
}
