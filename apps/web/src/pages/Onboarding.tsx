import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Check, CreditCard, Fingerprint, KeyRound, Nfc, ShieldCheck, Smartphone, Wallet } from "lucide-react";
import { decodeCardTag, explainError, parseCardId, readBalance } from "@kwanpass/clients";
import { bindCard, gatewayEnabled, issueCard, startTopUp, topUpStatus } from "../gateway";
import { writeDemoCard } from "../demo-card";
import { formatMoney } from "../display";
import { KghsNote } from "../ui";
import { nfcSupported, watchCards } from "../nfc";
import { loadOnboarding, saveOnboarding, shortAddress, stepFor, STEPS, type Onboarding, type Step } from "../onboarding";
import { passkeySupported } from "../passkey-support";
import { signal } from "../signal";
import { useClients } from "../useClients";
import { Banner, Shell, TxLink } from "./Shell";
import { Scanner } from "./Scanner";

const AMOUNTS = ["20", "50", "100"];
type TopUpPhase = "idle" | "paying" | "anchor" | "crediting";

/**
 * First run: zero to a passkey wallet, a card bound to it on-chain, and a first top-up.
 * Every step is a real Testnet transaction. KwanPass holds no key for the rider: the
 * passkey signs, the relay pays fees, the anchor (SEP-24) takes the payment.
 */
export function OnboardingPage() {
  const { clients, error: configError } = useClients();
  const [state, setState] = useState<Onboarding>(loadOnboarding);
  const [busy, setBusy] = useState<string | null>(null);
  const [bad, setBad] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [cardPath, setCardPath] = useState<"virtual" | "physical">("virtual");
  const [cardText, setCardText] = useState("");
  const [proof, setProof] = useState("");
  const [ghs, setGhs] = useState("20");
  const [phase, setPhase] = useState<TopUpPhase>("idle");
  const [checkout, setCheckout] = useState<string | null>(null);
  const [balance, setBalance] = useState<bigint | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const lastStep = useRef<Step | null>(null);
  const step = stepFor(state);
  const ready = Boolean(clients && gatewayEnabled(clients) && clients.config.smartAccount);

  function update(patch: Partial<Onboarding>) {
    setState((current) => {
      const next = { ...current, ...patch };
      saveOnboarding(next);
      return next;
    });
  }

  // Move focus to the new step's heading so screen readers hear the change.
  // Compared with the last step (not a first-render flag) so StrictMode's double effect run
  // doesn't steal focus on page load.
  useEffect(() => {
    if (lastStep.current !== null && lastStep.current !== step) headingRef.current?.focus();
    lastStep.current = step;
  }, [step]);

  useEffect(() => {
    if (!clients || !state.card) return;
    let stop = false;
    const read = () => readBalance(clients, BigInt(state.card!)).then((value) => { if (!stop) setBalance(value); }).catch(() => undefined);
    void read();
    if (step !== "done") return () => { stop = true; };
    const timer = window.setInterval(read, 15_000);
    return () => { stop = true; window.clearInterval(timer); };
  }, [clients, state.card, step]);

  async function run(label: string, action: () => Promise<void>) {
    setBusy(label);
    setBad(null);
    try {
      await action();
    } catch (error) {
      setBad(error instanceof Error ? explainError(error) : String(error));
    } finally {
      setBusy(null);
    }
  }

  function createWallet() {
    return run("create", async () => {
      if (!clients) return;
      const { createPasskeyWallet } = await import("../passkey");
      const made = await createPasskeyWallet(clients, name.trim() || "KwanPass rider");
      signal("ok");
      update({ wallet: made.contractId, walletTx: made.hash });
    });
  }

  function connectExisting() {
    return run("connect", async () => {
      if (!clients) return;
      const { connectPasskeyWallet } = await import("../passkey");
      update({ wallet: await connectPasskeyWallet(clients) });
    });
  }

  function getVirtualCard() {
    return run("issue", async () => {
      if (!clients || !state.wallet) return;
      const issued = await issueCard(clients, state.wallet);
      signal("ok");
      update({ card: issued.card, cardTx: issued.hash });
    });
  }

  function linkPhysicalCard() {
    return run("link", async () => {
      if (!clients || !state.wallet) return;
      const card = parseCardId(cardText);
      if (!/^[0-9a-f]{32}$/.test(proof)) throw new Error("The link code is 32 letters and numbers, printed on the card or stored on its tag.");
      const owner = await clients.fare.owner_of({ card });
      if (owner.result && owner.result !== state.wallet) throw new Error("This card already belongs to another wallet. Ask operations to move it.");
      const res = await bindCard(clients, card, state.wallet, proof);
      signal("ok");
      update({ card: card.toString(), cardTx: res.hash });
    });
  }

  function applyTag(text: string) {
    try {
      const tag = decodeCardTag(text);
      setCardText(tag.card.toString());
      if (tag.proof) setProof(tag.proof);
      setBad(null);
    } catch (error) {
      setBad(error instanceof Error ? error.message : "That isn't a KwanPass card.");
    }
  }

  async function readNfc() {
    const controller = new AbortController();
    try {
      await watchCards((text) => { applyTag(text); controller.abort(); }, (message) => setBad(message), controller.signal);
    } catch (error) {
      setBad(error instanceof Error ? error.message : "NFC did not start.");
    }
  }

  async function topUp() {
    if (!clients || !state.card) return;
    const card = BigInt(state.card);
    setBad(null);
    // Open the window inside the click so the browser allows it, then point it at the anchor.
    const popup = window.open("about:blank", "kwanpass-topup", "width=440,height=720");
    try {
      setPhase("paying");
      const before = await readBalance(clients, card);
      const start = await startTopUp(clients, card, Number(ghs).toFixed(2));
      if (popup) popup.location.href = start.url;
      setCheckout(start.url);
      for (let i = 0; i < 150; i += 1) {
        await new Promise((resolve) => setTimeout(resolve, 3000));
        const tx = await topUpStatus(clients, start.id).catch(() => null);
        if (!tx) continue;
        if (tx.status === "error" || tx.status === "expired") throw new Error(`The payment ended with status “${tx.status}”. Nothing was charged to the card.`);
        if (tx.status === "pending_stellar" || tx.status === "pending_anchor") setPhase("anchor");
        if (tx.status !== "completed") continue;
        setPhase("crediting");
        // The pool watcher credits the card (top_up_ref) a few seconds after the anchor pays.
        for (let j = 0; j < 40; j += 1) {
          const now = await readBalance(clients, card).catch(() => before);
          if (now > before) {
            setBalance(now);
            signal("ok");
            update({ topupTx: tx.stellar_transaction_id ?? "", topupGhs: ghs });
            setPhase("idle");
            return;
          }
          await new Promise((resolve) => setTimeout(resolve, 3000));
        }
        throw new Error("The anchor paid, but the card isn't credited yet. It usually lands within a minute: check your card page.");
      }
      throw new Error("The payment is still open. Finish it in the KwanPass anchor window, then try again.");
    } catch (error) {
      setPhase("idle");
      setBad(error instanceof Error ? error.message : "The top-up did not finish.");
    }
  }

  function finish() {
    if (!state.card) return;
    writeDemoCard(state.card);
    try {
      localStorage.setItem("kwanpass.wallet.card", state.card);
    } catch {
      // The card page still gets the card through writeDemoCard's event.
    }
  }

  const stepIndex = step === "done" ? STEPS.length : STEPS.findIndex(([id]) => id === step);

  return (
    <Shell role="Start" title="Get your KwanPass" lede="Three steps, about two minutes: a passkey wallet, a card that belongs to it, and your first top-up.">
      {configError ? <Banner kind="bad">{configError}</Banner> : null}
      {step === "done" ? (
        <p className="testnet-flag testnet-inline" data-testid="testnet-note">Stellar Testnet: no real money moved.</p>
      ) : (
        <aside className="testnet-note" aria-label="Testnet" data-testid="testnet-note">
          <span className="testnet-note-tag">Stellar Testnet</span>
          <p>
            No real money moves, and every step is a real Testnet transaction. To pay, use Paystack&apos;s test MoMo number{" "}
            <strong translate="no">055 123 4987</strong> or test card <strong translate="no">4084 0840 8408 4081</strong> (any future expiry, CVV 408).
          </p>
        </aside>
      )}

      <div className="onboard">
        <ol className="setup-steps" aria-label="Setup progress">
          {STEPS.map(([id, label], index) => {
            const done = index < stepIndex;
            const current = index === stepIndex;
            const detail =
              id === "wallet" && state.wallet ? shortAddress(state.wallet)
              : id === "card" && state.card ? `Card ${state.card}`
              : id === "topup" && state.topupTx ? `KGHS ${state.topupGhs} added`
              : id === "topup" && state.skippedTopUp ? "Skipped"
              : current ? "Now" : "Next";
            return (
              <li key={id} className={`step${done ? " is-done" : ""}${current ? " is-current" : ""}`} aria-current={current ? "step" : undefined}>
                <span className="step-dot" aria-hidden="true">{done ? <Check size={16} strokeWidth={3} /> : index + 1}</span>
                <span className="step-text">
                  <strong>{label}</strong>
                  <span translate={id === "wallet" && state.wallet ? "no" : undefined}>{detail}</span>
                </span>
                <span className="visually-hidden">{done ? ", done" : current ? ", current step" : ""}</span>
              </li>
            );
          })}
        </ol>

        {step === "wallet" ? (
          <section className="panel stack onboard-step" aria-labelledby="step-title" data-testid="step-wallet">
            <p className="eyebrow">Step 1 of 3</p>
            <h2 id="step-title" ref={headingRef} tabIndex={-1}>Create your passkey wallet</h2>
            <p>Your phone&apos;s fingerprint, face, or screen lock becomes the key to your money. There&apos;s no seed phrase to write down and no password to forget.</p>
            <ul className="promise">
              <li><Fingerprint size={20} strokeWidth={1.9} aria-hidden="true" /><span>The key stays on this device. KwanPass never sees it.</span></li>
              <li><ShieldCheck size={20} strokeWidth={1.9} aria-hidden="true" /><span>A smart wallet on Stellar that only your passkey can move.</span></li>
              <li><Wallet size={20} strokeWidth={1.9} aria-hidden="true" /><span>KwanPass pays the network fee, so you never need XLM.</span></li>
            </ul>
            {!passkeySupported() ? <Banner kind="warn">This browser can&apos;t create passkeys. Open KwanPass in Chrome, Safari, or Edge on your phone.</Banner> : null}
            {clients && !ready ? <Banner kind="warn">This network config has no KwanPass gateway, so passkey wallets are off.</Banner> : null}
            <label>
              <span>Your first name <span className="optional">(optional)</span></span>
              <input value={name} onChange={(event) => setName(event.target.value)} autoComplete="given-name" placeholder="Ama…" maxLength={40} data-testid="onboard-name" />
            </label>
            <p className="hint">It labels the passkey on this phone. It isn&apos;t stored on-chain.</p>
            <button className="button xl wide" type="button" data-testid="onboard-create" disabled={!ready || !passkeySupported() || busy !== null} onClick={() => void createWallet()}>
              <Fingerprint size={22} strokeWidth={2} aria-hidden="true" />
              {busy === "create" ? "Confirm, then creating your wallet…" : "Create passkey wallet"}
            </button>
            {busy === "create" ? <p className="hint" role="status">Your wallet is being deployed on Stellar Testnet. This takes about 10 seconds.</p> : null}
            <button className="link-button" type="button" disabled={!ready || busy !== null} onClick={() => void connectExisting()}>
              {busy === "connect" ? "Waiting for your passkey…" : "I already have a KwanPass passkey"}
            </button>
          </section>
        ) : null}

        {step === "card" ? (
          <section className="panel stack onboard-step" aria-labelledby="step-title" data-testid="step-card">
            <p className="eyebrow">Step 2 of 3</p>
            <h2 id="step-title" ref={headingRef} tabIndex={-1}>Get your card</h2>
            <p>Your card is a number on the fare contract. Linking it to your wallet means only your passkey can freeze it or move its money.</p>
            {state.walletTx ? <p className="hint">Wallet created: <TxLink hash={state.walletTx} /></p> : null}
            <div className="choice" role="radiogroup" aria-label="Card type">
              <button type="button" role="radio" aria-checked={cardPath === "virtual"} className="choice-card" onClick={() => setCardPath("virtual")} data-testid="choose-virtual">
                <Smartphone size={22} strokeWidth={1.9} aria-hidden="true" />
                <strong>Virtual card</strong>
                <span>Ready now. Show its code on your phone at the validator.</span>
              </button>
              <button type="button" role="radio" aria-checked={cardPath === "physical"} className="choice-card" onClick={() => setCardPath("physical")} data-testid="choose-physical">
                <CreditCard size={22} strokeWidth={1.9} aria-hidden="true" />
                <strong>I have a card</strong>
                <span>Link a KwanPass card or tag with its link code.</span>
              </button>
            </div>
            {cardPath === "virtual" ? (
              <>
                <button className="button xl wide" type="button" data-testid="onboard-issue" disabled={busy !== null} onClick={() => void getVirtualCard()}>
                  {busy === "issue" ? "Linking your card on-chain…" : "Get my virtual card"}
                </button>
                <p className="hint">KwanPass picks a free Testnet card number and links it to your wallet with one on-chain transaction.</p>
              </>
            ) : (
              <form className="stack" onSubmit={(event) => { event.preventDefault(); void linkPhysicalCard(); }}>
                <div className="chips">
                  {nfcSupported() ? (
                    <button className="button secondary" type="button" onClick={() => void readNfc()}>
                      <Nfc size={18} strokeWidth={2} aria-hidden="true" /> Read with NFC
                    </button>
                  ) : null}
                  <Scanner onResult={applyTag} />
                </div>
                <label>
                  Card number
                  <input inputMode="numeric" autoComplete="off" value={cardText} onChange={(event) => setCardText(event.target.value.trim())} data-testid="onboard-card" />
                </label>
                <label>
                  Link code
                  <input autoComplete="off" spellCheck={false} value={proof} onChange={(event) => setProof(event.target.value.trim().toLowerCase())} placeholder="32 characters…" maxLength={32} data-testid="onboard-proof" translate="no" />
                </label>
                <button className="button xl wide" type="submit" disabled={busy !== null || !cardText || proof.length !== 32} data-testid="onboard-link">
                  {busy === "link" ? "Linking your card…" : "Link this card"}
                </button>
              </form>
            )}
          </section>
        ) : null}

        {step === "topup" ? (
          <section className="panel stack onboard-step" aria-labelledby="step-title" data-testid="step-topup">
            <p className="eyebrow">Step 3 of 3</p>
            <h2 id="step-title" ref={headingRef} tabIndex={-1}>Add your first top-up</h2>
            <p>Pay in cedis with mobile money or a card. The KwanPass anchor confirms the payment, sends KGHS on Stellar, and your card is credited once.</p>
            {state.cardTx ? <p className="hint">Card {state.card} linked: <TxLink hash={state.cardTx} /></p> : null}
            <div className="amounts" role="group" aria-label="Amount">
              {AMOUNTS.map((amount) => (
                <button key={amount} className="button secondary" type="button" aria-pressed={ghs === amount} disabled={phase !== "idle"} onClick={() => setGhs(amount)}>
                  <span>{amount}</span>
                  <small>GHS</small>
                </button>
              ))}
            </div>
            <button className="button xl wide" type="button" data-testid="onboard-topup" disabled={phase !== "idle" || !ready} onClick={() => void topUp()}>
              {phase === "idle" ? `Pay GHS ${ghs}` : "Waiting for payment…"}
            </button>
            {phase !== "idle" ? (
              <ol className="progress-list" aria-live="polite" data-testid="topup-progress">
                <li className={phase === "paying" ? "is-current" : "is-done"}>Pay in the KwanPass anchor window</li>
                <li className={phase === "anchor" ? "is-current" : phase === "crediting" ? "is-done" : ""}>Anchor sends KGHS on Stellar</li>
                <li className={phase === "crediting" ? "is-current" : ""}>Card credited on the fare contract</li>
              </ol>
            ) : null}
            {phase !== "idle" && checkout ? <a href={checkout} target="kwanpass-topup" rel="noreferrer">Reopen the payment window</a> : null}
            <button className="link-button" type="button" disabled={phase !== "idle"} onClick={() => update({ skippedTopUp: true })} data-testid="onboard-skip">
              Skip for now
            </button>
          </section>
        ) : null}

        {step === "done" && state.card ? (
          <section className="panel stack onboard-step onboard-done" aria-labelledby="step-title" data-testid="step-done">
            <h2 id="step-title" ref={headingRef} tabIndex={-1}>You&apos;re ready to ride</h2>
            <div className="pass mini-pass" aria-label={`KwanPass card ${state.card}`} role="img">
              <span className="pass-top" aria-hidden="true">
                <span>KwanPass</span>
                <span className="chip" />
              </span>
              <p className="eyebrow" aria-hidden="true">Balance</p>
              <p className="balance" data-testid="onboard-balance" aria-hidden="true">
                {balance === null ? "…" : formatMoney(balance).replace("GHS ", "")} <small>GHS</small>
              </p>
              <p className="number" aria-hidden="true">{state.card}</p>
              <span className="kente-mini" aria-hidden="true" />
            </div>
            <p className="visually-hidden" aria-live="polite">{balance === null ? "" : `Balance ${formatMoney(balance)}`}</p>
            <dl className="receipt-list">
              {state.walletTx ? (<div><dt><KeyRound size={16} aria-hidden="true" /> Passkey wallet</dt><dd><TxLink hash={state.walletTx} /></dd></div>) : null}
              {state.cardTx ? (<div><dt><CreditCard size={16} aria-hidden="true" /> Card {state.card} linked</dt><dd><TxLink hash={state.cardTx} /></dd></div>) : null}
              {state.topupTx ? (<div><dt><Wallet size={16} aria-hidden="true" /> KGHS {state.topupGhs} top-up</dt><dd><TxLink hash={state.topupTx} /></dd></div>) : null}
            </dl>
            <KghsNote />
            <Link className="button xl wide" to="/commuter" onClick={finish} data-testid="onboard-finish">Open my card</Link>
            <Link className="button secondary wide" to="/wallet" onClick={finish}>Freeze, refund, and wallet settings</Link>
          </section>
        ) : null}

        {bad ? <Banner kind="bad">{bad}</Banner> : null}
      </div>
    </Shell>
  );
}
