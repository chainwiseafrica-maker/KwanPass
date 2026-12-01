import { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { explainError, parseCardId, readValidator, type KwanpassClients } from "@kwanpass/clients";
import { demoGrantOps, enrolOps, gatewayHealth, noteCardFreeze } from "../gateway";
import { hasOpsRole, opsRefund, opsSetCardBlocked, opsSetValidatorActive } from "../passkey";
import { explainRefundError } from "../recovery";
import { RefundButton } from "../recovery-field";
import { Banner, TxLink } from "./Shell";

type Notice = { ok: boolean; text: string; hash?: string } | null;

/**
 * Fraud desk for an operator signed in with a passkey. The FareEngine checks the scoped ops
 * role on-chain (set_ops, granted by the admin key on the server); the relay pays the fee.
 * The role can block or unblock cards and switch registered validators on or off. Fares,
 * splits, card binding and upgrades stay with the admin key.
 */
export function OpsDesk({ clients, address, onDone, preview = false }: { clients: KwanpassClients; address: string; onDone: () => void; preview?: boolean }) {
  const [role, setRole] = useState<boolean | null>(null);
  const [demoOps, setDemoOps] = useState(false);
  const [demoPass, setDemoPass] = useState("");
  const [code, setCode] = useState("");
  const [cardText, setCardText] = useState("");
  const [cardBlocked, setCardBlocked] = useState<boolean | null>(null);
  const [validator, setValidator] = useState(clients.config.accounts.validator);
  const [reg, setReg] = useState<{ operator: string; active: boolean } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  useEffect(() => {
    if (preview) {
      setRole(true);
      setDemoOps(true);
      setCardText("9001");
      setCardBlocked(true);
      return;
    }
    let stop = false;
    setRole(null);
    hasOpsRole(clients, address).then((ok) => { if (!stop) setRole(ok); }).catch(() => { if (!stop) setRole(false); });
    gatewayHealth(clients).then((h) => { if (!stop) setDemoOps(Boolean(h.demoOps)); }).catch(() => { if (!stop) setDemoOps(false); });
    return () => { stop = true; };
  }, [clients, address, preview]);

  let card: bigint | null = null;
  try {
    card = cardText.trim() ? parseCardId(cardText.trim()) : null;
  } catch {
    card = null;
  }

  useEffect(() => {
    if (preview || card === null) {
      if (!preview) setCardBlocked(null);
      return;
    }
    let stop = false;
    const timer = window.setTimeout(() => {
      clients.fare.card_blocked({ card: card! }).then((tx) => { if (!stop) setCardBlocked(Boolean(tx.result)); }).catch(() => undefined);
    }, 300);
    return () => { stop = true; window.clearTimeout(timer); };
  }, [clients, card, preview]);

  useEffect(() => {
    if (!/^G[A-Z2-7]{55}$/.test(validator)) { setReg(null); return; }
    let stop = false;
    readValidator(clients, validator).then((value) => { if (!stop) setReg(value ? { operator: value.operator, active: value.active } : null); }).catch(() => { if (!stop) setReg(null); });
    return () => { stop = true; };
  }, [clients, validator, notice]);

  async function run(label: string, action: () => Promise<Notice>) {
    setBusy(label);
    setNotice(null);
    try {
      setNotice(await action());
      onDone();
    } catch (error) {
      setNotice({ ok: false, text: explainError(error, "fare") });
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="panel stack ops-desk" aria-labelledby="desk-title" data-testid="ops-desk">
      <div className="desk-head">
        <span className="identity-mark passkey" aria-hidden="true"><ShieldCheck size={20} strokeWidth={2} /></span>
        <h2 id="desk-title">Fraud desk</h2>
      </div>
      {role === null ? <p className="hint" aria-busy="true">Checking the ops role on the ledger…</p> : null}
      {role === false ? (
        <div className="stack">
          <p data-testid="ops-no-role">Signed in (no ops role yet). The contract only accepts Fraud desk changes from a wallet the admin has approved.</p>
          {demoOps ? (
            <div className="stack">
              <label>
                Demo passphrase
                <input
                  type="password"
                  autoComplete="off"
                  value={demoPass}
                  onChange={(event) => setDemoPass(event.target.value)}
                  data-testid="ops-demo-pass"
                />
              </label>
              <button
                className="button xl wide"
                type="button"
                data-testid="ops-demo-grant"
                disabled={busy !== null || demoPass.trim() === ""}
                onClick={() => void run("demo", async () => {
                  const res = await demoGrantOps(clients, address, demoPass.trim());
                  setRole(await hasOpsRole(clients, address));
                  return { ok: true, text: "Ops role granted on Testnet (demo).", hash: res.hash };
                })}
              >
                {busy === "demo" ? "Granting the role…" : "Grant ops role to this wallet (demo)"}
              </button>
            </div>
          ) : null}
          <form className="stack" onSubmit={(event) => {
            event.preventDefault();
            void run("enrol", async () => {
              const res = await enrolOps(clients, address, code);
              setRole(await hasOpsRole(clients, address));
              return { ok: true, text: "Ops role granted on-chain.", hash: res.hash };
            });
          }}>
            <label>
              Invite code
              <input value={code} onChange={(event) => setCode(event.target.value)} autoComplete="off" spellCheck={false} data-testid="ops-invite" />
            </label>
            <button className="button wide" type="submit" disabled={busy !== null || code.trim() === ""} data-testid="ops-enrol">
              {busy === "enrol" ? "Granting the role…" : "Request the ops role"}
            </button>
          </form>
          <p className="hint">On Testnet, use the demo grant above when it is shown. Otherwise an admin pastes an invite here. This desk does not print secrets.</p>
        </div>
      ) : null}
      {role ? (
        <div className="desk-grid">
          <form className="stack" aria-labelledby="desk-card" onSubmit={(event) => event.preventDefault()}>
            <h3 id="desk-card">Card</h3>
            <label>
              Card number
              <input inputMode="numeric" value={cardText} onChange={(event) => setCardText(event.target.value)} data-testid="desk-card" autoComplete="off" />
            </label>
            <p className="hint" aria-live="polite" data-testid="desk-card-status">
              {card === null ? "Enter a card to see its status." : cardBlocked === null ? "Reading…" : cardBlocked ? "Blocked: taps are refused." : "Active."}
            </p>
            <div className="row">
              <button className="button danger grow" type="button" data-testid="desk-block" disabled={busy !== null || card === null || cardBlocked === true} onClick={() => void run("block", async () => {
                const hash = await opsSetCardBlocked(clients, address, card!, true);
                await noteCardFreeze(clients, address, card!, "ops", "fraud desk block").catch(() => undefined);
                setCardBlocked(true);
                return { ok: true, text: `Card ${card} blocked.`, hash };
              })}>
                {busy === "block" ? "Confirm with your passkey…" : "Block"}
              </button>
              <RefundButton
                busy={busy === "refund"}
                disabled={busy !== null || card === null || cardBlocked !== true}
                onRefund={() => void run("refund", async () => {
                  try {
                    const hash = await opsRefund(clients, address, card!);
                    return { ok: true, text: `Refunded card ${card} to the recovery address the owner stored. This desk cannot choose a different address.`, hash };
                  } catch (error) {
                    throw new Error(explainRefundError(error), { cause: error });
                  }
                })}
              />
              <button className="button secondary grow" type="button" data-testid="desk-unblock" disabled={busy !== null || card === null || cardBlocked === false} onClick={() => void run("unblock", async () => {
                const hash = await opsSetCardBlocked(clients, address, card!, false);
                setCardBlocked(false);
                return { ok: true, text: `Card ${card} unblocked.`, hash };
              })}>
                {busy === "unblock" ? "Confirm with your passkey…" : "Unblock"}
              </button>
            </div>
            <p className="hint" data-testid="desk-refund-hint">Refund is available once the card is blocked. It pays the whole balance to the recovery address the owner saved. This desk cannot type a different address.</p>
          </form>
          <form className="stack" aria-labelledby="desk-validator" onSubmit={(event) => event.preventDefault()}>
            <h3 id="desk-validator">Validator</h3>
            <label>
              Validator address
              <input value={validator} onChange={(event) => setValidator(event.target.value.trim())} spellCheck={false} autoComplete="off" translate="no" data-testid="desk-validator" />
            </label>
            <p className="hint" aria-live="polite" data-testid="desk-validator-status">
              {reg ? `${reg.active ? "On" : "Off"}. Pays operator ${reg.operator.slice(0, 4)}…${reg.operator.slice(-4)}.` : "Not registered, or not a G… address."}
            </p>
            <button className={`button wide ${reg?.active ? "danger" : ""}`} type="button" data-testid="desk-validator-toggle" disabled={busy !== null || !reg} onClick={() => void run("validator", async () => {
              const next = !reg!.active;
              const hash = await opsSetValidatorActive(clients, address, validator, next);
              return { ok: true, text: `Validator switched ${next ? "on" : "off"}.`, hash };
            })}>
              {busy === "validator" ? "Confirm with your passkey…" : reg?.active ? "Switch off" : "Switch on"}
            </button>
          </form>
        </div>
      ) : null}
      <p className="hint">Each change is confirmed with your passkey and checked by the fare contract. Fares, splits, and new validators stay with the admin key.</p>
      {notice ? <Banner kind={notice.ok ? "ok" : "bad"}>{notice.text} {notice.hash ? <TxLink hash={notice.hash} /> : null}</Banner> : null}
    </section>
  );
}
