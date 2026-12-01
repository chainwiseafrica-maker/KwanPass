import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Bus, Car, Check, Fingerprint } from "lucide-react";
import { ECONOMICS, decodeCardTag, parseCardId, readBalance } from "@kwanpass/clients";
import { classifyError } from "../human";
import { GatewayError, bindCard, gatewayEnabled, issueCard } from "../gateway";
import { writeDemoCard } from "../demo-card";
import { formatHero, formatMoney } from "../display";
import { useTopUp } from "../useTopUp";
import { nfcSupported, watchCards } from "../nfc";
import { requireKyc } from "../kyc";
import {
  DRIVER_PROGRESS,
  RIDER_PROGRESS,
  loadOnboarding,
  saveOnboarding,
  shownStep,
  type AccountRole,
  type Onboarding,
  type Step,
} from "../onboarding";
import {
  PHONE_HINT,
  PERMIT_HINT,
  VEHICLE_HINT,
  FULL_NAME_HINT,
  digitsPhone,
  driverProfileComplete,
  normalizePermit,
  normalizeVehicle,
  validFirstName,
  validFullName,
  validPhone,
  type DriverProfile,
} from "../profile";
import { passkeySupported } from "../passkey-support";
import { signal } from "../signal";
import { useClients } from "../useClients";
import { PassFace } from "../PassFace";
import { Banner, Shell, TxLink } from "./Shell";
import { Scanner } from "./Scanner";
import { TestPaymentNote } from "./TestPayment";
import { StatePanel } from "./StatePanel";
import { MeterSetup } from "./MeterSetup";

const AMOUNTS = ["10", "20", "50", "100"];

function roleFromQuery(value: string | null): AccountRole | undefined {
  return value === "rider" || value === "driver" ? value : undefined;
}

/**
 * First run. One passkey for both roles. A rider gets a card and adds money.
 * A driver records the taxi, submits the identity check, and sets this phone up as the meter.
 */
export function OnboardingPage({
  initialRole,
  onAdvanced,
  accountWallet,
}: {
  initialRole?: AccountRole;
  onAdvanced?: () => void;
  /** When set, load only this passkey's setup so another account cannot inherit the name. */
  accountWallet?: string | null;
}) {
  const { clients, error: configError } = useClients();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const change = params.get("change") === "1";
  const intent = params.get("intent");
  const [state, setState] = useState<Onboarding>(() => {
    const loaded = accountWallet ? loadOnboarding(accountWallet) : loadOnboarding();
    if (change) return loaded;
    // R5-7: /driver/* and ?role=driver must switch into the driver flow even if this phone was a rider.
    const requested = initialRole ?? roleFromQuery(params.get("role"));
    if (requested && requested !== loaded.role) {
      const next = { ...loaded, role: requested };
      saveOnboarding(next);
      return next;
    }
    return loaded;
  });
  const [busy, setBusy] = useState<string | null>(null);
  const [bad, setBad] = useState<string | null>(null);
  const [name, setName] = useState(state.holder ?? "");
  const [phone, setPhone] = useState(state.phone ?? "");
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [cardPath, setCardPath] = useState<"virtual" | "physical">("virtual");
  const phoneRef = useRef<HTMLInputElement>(null);
  const [cardText, setCardText] = useState("");
  const [proof, setProof] = useState("");
  const [ghs, setGhs] = useState("20");
  const [balance, setBalance] = useState<bigint | null>(null);
  const topup = useTopUp(clients, state.card ?? null);
  const phase = topup.credit
    ? "idle"
    : !topup.pending
      ? "idle"
      : topup.stage === "crediting"
        ? "crediting"
        : topup.stage === "anchor"
          ? "sending"
          : "paying";
  const [driverForm, setDriverForm] = useState<DriverProfile>({
    fullName: state.driver?.fullName ?? state.holder ?? "",
    phone: state.driver?.phone ?? "",
    momo: state.driver?.momo ?? "",
    vehicle: state.driver?.vehicle ?? "",
    permit: state.driver?.permit ?? "",
  });
  const headingRef = useRef<HTMLHeadingElement>(null);
  const lastStep = useRef<Step | null>(null);
  const driverCheck = requireKyc("driver-go-online", { account: state.wallet ?? "" });
  const step = shownStep(driverCheck.status === "verified" ? { ...state, identitySubmitted: true } : state, { change, intent });
  const riderCardOnly = intent === "rider-card";
  const ready = Boolean(clients && gatewayEnabled(clients) && clients.config.smartAccount);
  const driving = state.role === "driver" && !riderCardOnly;

  function update(patch: Partial<Onboarding>) {
    setState((current) => {
      const next = { ...current, ...patch };
      saveOnboarding(next);
      return next;
    });
    onAdvanced?.();
  }

  useEffect(() => {
    if (state.role === "driver" && !state.identitySubmitted && driverCheck.status === "verified") {
      update({ identitySubmitted: true });
    }
  }, [state.role, state.identitySubmitted, driverCheck.status]);

  useEffect(() => {
    if (!clients || !ready) return;
    let cancelled = false;
    void import("../passkey")
      .then(({ restorePasskeyWallet }) => restorePasskeyWallet(clients))
      .then((wallet) => {
        if (cancelled || !wallet) return;
        if (state.wallet === wallet) return;
        const saved = loadOnboarding(wallet);
        if (saved.wallet === wallet && (saved.driver || saved.holder || saved.meterReady || saved.card)) {
          setState(saved);
          saveOnboarding(saved);
          onAdvanced?.();
          return;
        }
        // New or different passkey: keep the role, clear the previous person's details.
        const next: Onboarding = {
          role: state.role ?? (driving ? "driver" : undefined),
          wallet,
        };
        setState(next);
        saveOnboarding(next);
        setName("");
        setPhone("");
        setDriverForm({ fullName: "", phone: "", momo: "", vehicle: "", permit: "" });
        onAdvanced?.();
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [clients, ready, state.wallet, state.role, driving]);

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
      const notice = classifyError(error);
      setBad(notice.text);
    } finally {
      setBusy(null);
    }
  }

  function createPasskey() {
    return run("create", async () => {
      if (!clients) return;
      const trimmed = name.trim();
      let nextPhone = state.phone;
      let nextHolder = state.holder;
      let passkeyLabel: string;
      if (driving) {
        if (trimmed && !validFullName(trimmed)) throw new Error("Enter your full name, first and last, as on your licence.");
        if (validFullName(trimmed)) nextHolder = trimmed;
        passkeyLabel = nextHolder || "KwanPass driver";
      } else {
        if (!validFirstName(trimmed)) throw new Error("Use letters for the first name, or leave it blank.");
        nextPhone = digitsPhone(phone);
        if (!validPhone(nextPhone)) {
          setPhoneError("Type a Ghana mobile number in the field above. The placeholder is only an example. Paystack’s test MoMo 055 123 4987 also works here.");
          phoneRef.current?.focus();
          return;
        }
        setPhoneError(null);
        nextHolder = trimmed || undefined;
        passkeyLabel = trimmed || "KwanPass rider";
      }
      const { createPasskeyWallet } = await import("../passkey");
      const made = await createPasskeyWallet(clients, passkeyLabel);
      signal("ok");
      update({
        wallet: made.contractId,
        walletTx: made.hash,
        holder: nextHolder,
        phone: driving ? state.phone : nextPhone,
      });
    });
  }

  function connectExisting() {
    return run("connect", async () => {
      if (!clients) return;
      let nextPhone = state.phone;
      const trimmed = name.trim();
      if (driving) {
        if (trimmed && !validFullName(trimmed)) throw new Error("Enter your full name, first and last, as on your licence.");
      } else {
        if (!validFirstName(trimmed)) throw new Error("Use letters for the first name, or leave it blank.");
        nextPhone = digitsPhone(phone);
        if (!validPhone(nextPhone)) {
          setPhoneError("Type a Ghana mobile number in the field above. The placeholder is only an example. Paystack’s test MoMo 055 123 4987 also works here.");
          phoneRef.current?.focus();
          return;
        }
        setPhoneError(null);
      }
      const { connectPasskeyWallet } = await import("../passkey");
      update({
        wallet: await connectPasskeyWallet(clients),
        holder: validFullName(trimmed) ? trimmed : state.holder,
        phone: driving ? state.phone : nextPhone,
      });
    });
  }

  function persistCard(card: string) {
    writeDemoCard(card);
    try {
      localStorage.setItem("kwanpass.wallet.card", card);
    } catch {
      // The card page still gets the card through writeDemoCard's event.
    }
  }

  function getVirtualCard() {
    return run("issue", async () => {
      if (!clients || !state.wallet) return;
      const issued = await issueCard(clients, state.wallet);
      signal("ok");
      persistCard(issued.card);
      update({ card: issued.card, cardTx: issued.hash });
    });
  }

  function linkPhysicalCard() {
    return run("link", async () => {
      if (!clients || !state.wallet) return;
      const card = parseCardId(cardText);
      if (!/^[0-9a-f]{32}$/.test(proof)) throw new Error("The link code is 32 letters and numbers, printed on the card or stored on its tag.");
      const owner = await clients.fare.owner_of({ card });
      if (owner.result && owner.result !== state.wallet) throw new Error("This card already belongs to someone else. Ask operations to move it.");
      const res = await bindCard(clients, card, state.wallet, proof);
      signal("ok");
      persistCard(card.toString());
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
      setBad(error instanceof Error ? error.message : "The card could not be read.");
    }
  }

  useEffect(() => {
    if (!topup.credit || !state.card || state.topupTx) return;
    const card = BigInt(state.card);
    signal("ok");
    update({ topupTx: topup.credit.paymentHash, topupGhs: formatHero(BigInt(topup.credit.amount)) });
    if (!clients) return;
    void readBalance(clients, card)
      .then(setBalance)
      .catch(() => undefined);
  }, [topup.credit, state.card, state.topupTx, clients]);

  useEffect(() => {
    if (topup.error) setBad(topup.error);
  }, [topup.error]);

  async function topUp() {
    if (!clients || !state.card) return;
    const amount = Number(ghs).toFixed(2);
    const decision = requireKyc("rider-first-topup", { card: state.card, amountGhs: amount });
    if (decision.status !== "verified") {
      navigate(`${decision.to}?next=/start&card=${state.card}&amount=${ghs}`);
      return;
    }
    setBad(null);
    try {
      await topup.start(amount);
    } catch (error) {
      if (error instanceof GatewayError && (error.code === "verification_needed" || error.code === "verification_rejected")) {
        const again = requireKyc("rider-first-topup", { card: state.card, amountGhs: amount });
        navigate(`${again.to || "/verify/rider"}?next=/start&card=${state.card}&amount=${ghs}`);
        return;
      }
      setBad(error instanceof Error ? error.message : "The top-up did not finish.");
    }
  }

  function finish() {
    if (!state.card) return;
    persistCard(state.card);
  }

  function pickRole(role: AccountRole) {
    update({ role });
    if (change || params.get("role")) navigate("/start", { replace: true });
  }

  function leaveDriver() {
    update({ role: undefined });
    navigate("/start", { replace: true });
  }

  function saveDriver() {
    const next: DriverProfile = {
      fullName: (driverForm.fullName || state.holder || "").trim().replace(/\s+/g, " "),
      phone: digitsPhone(driverForm.phone),
      momo: digitsPhone(driverForm.momo),
      vehicle: normalizeVehicle(driverForm.vehicle),
      permit: normalizePermit(driverForm.permit),
    };
    if (!driverProfileComplete(next)) {
      setBad("Check the phone numbers, the plate, and the permit. Each hint shows the shape we expect.");
      return;
    }
    setBad(null);
    update({ driver: next, holder: next.fullName });
  }

  const limit = formatMoney(ECONOMICS.dailyCap);
  const progress = driving ? DRIVER_PROGRESS : RIDER_PROGRESS;
  const progressOrder = driving ? ["passkey", "details", "identity", "meter"] : ["passkey", "card", "topup"];
  const progressIndex = step === "done" ? progress.length : progressOrder.indexOf(step);

  const title = step === "role" ? "Get your KwanPass" : driving ? "Drive with KwanPass" : "Get your card";
  const lede = step === "role"
    ? "A card for the ride, or a meter if you drive a taxi. One passkey covers both."
    : driving
      ? "Your name, the taxi, an identity check, then this phone as the meter."
      : "A passkey, your card, then money on it. About two minutes.";

  return (
    <Shell role="Start" title={title} lede={lede} dense>
      {configError ? <Banner kind="bad">{configError}</Banner> : null}

      <div className="onboard">
        {progressIndex >= 0 ? (
          <ol className="setup-steps" aria-label="Setup progress">
            {progress.map((label, index) => {
              const done = index < progressIndex;
              const current = index === progressIndex;
              return (
                <li key={label} className={`step${done ? " is-done" : ""}${current ? " is-current" : ""}`} aria-current={current ? "step" : undefined}>
                  <span className="step-dot" aria-hidden="true">{done ? <Check size={16} strokeWidth={3} /> : index + 1}</span>
                  <span className="step-text"><strong>{label}</strong></span>
                </li>
              );
            })}
          </ol>
        ) : null}

        {step === "role" ? (
          <section className="panel stack onboard-step" aria-labelledby="step-title" data-testid="step-role">
            <h2 id="step-title" ref={headingRef} tabIndex={-1}>What do you want to do?</h2>
            <div className="role-pick">
              <button type="button" className="choice-card" data-testid="role-rider" onClick={() => pickRole("rider")}>
                <Bus size={28} strokeWidth={1.8} aria-hidden="true" />
                <strong>I&apos;m riding</strong>
                <span>A card for the bus, the train, and the taxi.</span>
              </button>
              <button type="button" className="choice-card" data-testid="role-driver" onClick={() => pickRole("driver")}>
                <Car size={28} strokeWidth={1.8} aria-hidden="true" />
                <strong>I drive a taxi</strong>
                <span>Take fares on this phone and get paid.</span>
              </button>
            </div>
            <Link className="staff-signin" to="/staff">Staff sign-in</Link>
          </section>
        ) : null}

        {step === "passkey" ? (
          <section className="panel stack onboard-step" aria-labelledby="step-title" data-testid="step-passkey">
            <p className="eyebrow">{driving ? "Step 1 of 4" : "Step 1 of 3"}</p>
            <h2 id="step-title" ref={headingRef} tabIndex={-1}>Create your passkey</h2>
            <p>
              {driving
                ? "Your fingerprint, face, or screen lock signs you in. You will use it to get paid."
                : "Your fingerprint, face, or screen lock opens your card. There is no password to remember."}
            </p>
            {!passkeySupported() ? <Banner kind="warn">This browser can&apos;t create passkeys. Open KwanPass in Chrome, Safari, or Edge on your phone.</Banner> : null}
            {clients && !ready ? <Banner kind="warn">Passkeys need the KwanPass connection, which this network does not have.</Banner> : null}
            {driving ? (
              <p className="hint">Already signed in? Use <strong>I already have a passkey</strong>. Your name is collected with the taxi details next.</p>
            ) : (
            <label>
              <span>First name <span className="optional">(optional)</span></span>
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                autoComplete="given-name"
                placeholder="Ama"
                maxLength={80}
                data-testid="onboard-name"
              />
            </label>
            )}
            {driving ? null : (
              <label>
                Phone number
                <input
                  ref={phoneRef}
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  required
                  value={phone}
                  aria-invalid={phoneError ? true : undefined}
                  onChange={(event) => {
                    setPhone(event.target.value);
                    if (phoneError) setPhoneError(null);
                  }}
                  onBlur={() => {
                    const next = digitsPhone(phone);
                    if (!phone.trim()) {
                      setPhoneError("Enter a Ghana mobile number before you create a passkey.");
                      return;
                    }
                    if (!validPhone(next)) {
                      setPhoneError("Type a Ghana mobile number in the field above. The placeholder is only an example. Paystack’s test MoMo 055 123 4987 also works here.");
                      return;
                    }
                    setPhoneError(null);
                  }}
                  placeholder="e.g. 024 123 4567"
                  data-testid="onboard-phone"
                />
                {phoneError ? (
                  <span className="field-error" role="alert" data-testid="onboard-phone-error">{phoneError}</span>
                ) : (
                  <span className="hint">
                    Required. {PHONE_HINT} For Paystack test MoMo you can use <strong translate="no">055 123 4987</strong> — the same number the pay step uses.
                  </span>
                )}
              </label>
            )}
            <button className="button xl wide" type="button" data-testid="onboard-create" disabled={!ready || !passkeySupported() || busy !== null} onClick={() => void createPasskey()}>
              <Fingerprint size={22} strokeWidth={2} aria-hidden="true" />
              {busy === "create" ? "Confirm, then creating your passkey…" : "Create passkey"}
            </button>
            {busy === "create" ? <p className="hint" role="status">This takes about 10 seconds on Testnet.</p> : null}
            <button className="link-button" type="button" disabled={!ready || busy !== null} onClick={() => void connectExisting()}>
              {busy === "connect" ? "Waiting for your passkey…" : "I already have a passkey"}
            </button>
            {driving ? <button className="link-button" type="button" data-testid="not-a-driver" onClick={leaveDriver}>Not a driver? Go back</button> : null}
          </section>
        ) : null}

        {step === "card" ? (
          <section className="panel stack onboard-step" aria-labelledby="step-title" data-testid="step-card">
            <p className="eyebrow">Step 2 of 3</p>
            <h2 id="step-title" ref={headingRef} tabIndex={-1}>{state.card ? "Your card is ready" : "Create your card"}</h2>
            {state.card ? (
              <>
                <PassFace
                  tier="silver"
                  name={state.holder?.trim() || "KwanPass rider"}
                  balance={balance === null ? null : formatMoney(balance).replace("GHS ", "")}
                  last4={state.card}
                />
                <p><span className="basic-badge" data-testid="tier-basic">Basic</span></p>
                <p>Bus and train share a {limit} limit each day. A taxi fare comes off your balance in full.</p>
                <p>Next: add money. The first payment checks your number. You&apos;ll finish on your card, ready to tap.</p>
                {riderCardOnly ? (
                  <Link className="button xl wide" to="/card" onClick={() => { update({ cardSeen: true }); finish(); }} data-testid="onboard-add">
                    Open my card
                  </Link>
                ) : (
                  <button className="button xl wide" type="button" data-testid="onboard-add" onClick={() => update({ cardSeen: true })}>
                    Add money
                  </button>
                )}
              </>
            ) : cardPath === "virtual" ? (
              <>
                <p>A card number, linked to your passkey, so only you can freeze it or move the balance.</p>
                <p>Next: the card appears here, then you add money.</p>
                <button className="button xl wide" type="button" data-testid="onboard-issue" disabled={busy !== null || !state.wallet} onClick={() => void getVirtualCard()}>
                  {busy === "issue" ? "Creating your card…" : "Create my card"}
                </button>
                <button className="link-button" type="button" onClick={() => setCardPath("physical")}>I already have a card</button>
              </>
            ) : (
              <form className="stack" onSubmit={(event) => { event.preventDefault(); void linkPhysicalCard(); }}>
                <div className="chips">
                  {nfcSupported() ? (
                    <button className="button secondary" type="button" onClick={() => void readNfc()}>Read the card</button>
                  ) : null}
                  <Scanner onResult={applyTag} />
                </div>
                <label>
                  Card number
                  <input inputMode="numeric" autoComplete="off" value={cardText} onChange={(event) => setCardText(event.target.value.trim())} data-testid="onboard-card" />
                </label>
                <label>
                  Link code
                  <input autoComplete="off" spellCheck={false} value={proof} onChange={(event) => setProof(event.target.value.trim().toLowerCase())} placeholder="32 characters" maxLength={32} data-testid="onboard-proof" translate="no" />
                </label>
                <button className="button xl wide" type="submit" disabled={busy !== null || !cardText || proof.length !== 32} data-testid="onboard-link">
                  {busy === "link" ? "Linking your card…" : "Link this card"}
                </button>
                <button className="link-button" type="button" onClick={() => setCardPath("virtual")}>Create a card instead</button>
              </form>
            )}
          </section>
        ) : null}

        {step === "topup" ? (
          <section className="panel stack onboard-step" aria-labelledby="step-title" data-testid="step-topup">
            <p className="eyebrow">Step 3 of 3</p>
            <h2 id="step-title" ref={headingRef} tabIndex={-1}>Add money</h2>
              <p>Choose an amount. Pay with mobile money or a card. The first time, we check your mobile number and Ghana Card number before the payment starts.</p>
              <p>You&apos;ll finish on your card, ready to tap.</p>
              <div className="amounts" role="group" aria-label="Amount">
                {AMOUNTS.map((amount) => (
                  <button key={amount} className="button secondary" type="button" aria-pressed={ghs === amount} disabled={phase !== "idle"} onClick={() => setGhs(amount)}>
                    <span>{amount}</span>
                    <small>GHS</small>
                  </button>
                ))}
              </div>
              <button className="button xl wide" type="button" data-testid="onboard-topup" disabled={phase !== "idle" || topup.busy || !ready} onClick={() => void topUp()}>
                {phase === "idle" ? `Pay GHS ${ghs}` : "Waiting for payment…"}
              </button>
              {phase === "idle" ? <TestPaymentNote /> : null}
              {phase !== "idle" ? (
                <ol className="progress-list" aria-live="polite" data-testid="topup-progress">
                  <li className={phase === "paying" ? "is-current" : "is-done"}>Pay in the payment window</li>
                  <li className={phase === "sending" ? "is-current" : phase === "crediting" ? "is-done" : ""}>Sending KGHS to the pool</li>
                  <li className={phase === "crediting" ? "is-current" : ""}>Card credit confirmed</li>
                </ol>
              ) : null}
              {phase !== "idle" && topup.pending ? <a href={topup.pending.url} target="kwanpass-topup" rel="noreferrer">Reopen the payment window</a> : null}
              {phase !== "idle" ? (
                <button className="link-button" type="button" data-testid="onboard-topup-dismiss" onClick={() => topup.dismiss()}>
                  {phase === "crediting" ? "Balance already updated? Clear this wait" : "Cancel this wait"}
                </button>
              ) : null}
            <button className="link-button" type="button" disabled={phase !== "idle"} onClick={() => update({ skippedTopUp: true })} data-testid="onboard-skip">
              Skip for now
            </button>
          </section>
        ) : null}

        {step === "details" ? (
          <section className="panel stack onboard-step" aria-labelledby="step-title" data-testid="step-details">
            <p className="eyebrow">Step 2 of 4</p>
            <h2 id="step-title" ref={headingRef} tabIndex={-1}>You and your taxi</h2>
            <p>We keep this on this phone. It is how you get paid, and which taxi the meter belongs to.</p>
            <label>
              Full name
              <input
                value={driverForm.fullName}
                onChange={(event) => setDriverForm({ ...driverForm, fullName: event.target.value })}
                autoComplete="name"
                placeholder="Ama Mensah"
                maxLength={80}
                data-testid="driver-fullname"
              />
              <span className="hint">{FULL_NAME_HINT}</span>
            </label>
            <label>
              Phone number
              <input type="tel" inputMode="tel" autoComplete="tel" value={driverForm.phone} onChange={(event) => setDriverForm({ ...driverForm, phone: event.target.value })} placeholder="024 123 4567" data-testid="driver-phone" />
              <span className="hint">{PHONE_HINT}</span>
            </label>
            <label>
              Mobile money number
              <input type="tel" inputMode="tel" autoComplete="tel" value={driverForm.momo} onChange={(event) => setDriverForm({ ...driverForm, momo: event.target.value })} placeholder="024 123 4567" data-testid="driver-momo" />
              <span className="hint">The number that should receive your pay. {PHONE_HINT}</span>
            </label>
            <label>
              Vehicle registration
              <input value={driverForm.vehicle} onChange={(event) => setDriverForm({ ...driverForm, vehicle: event.target.value })} autoComplete="off" placeholder="GR 1234-21" data-testid="driver-vehicle" />
              <span className="hint">{VEHICLE_HINT}</span>
            </label>
            <label>
              Taxi permit
              <input value={driverForm.permit} onChange={(event) => setDriverForm({ ...driverForm, permit: event.target.value })} autoComplete="off" placeholder="TP-10482" data-testid="driver-permit" />
              <span className="hint">{PERMIT_HINT}</span>
            </label>
            <button className="button xl wide" type="button" data-testid="driver-details-save" onClick={saveDriver}>Save and continue</button>
            <button className="link-button" type="button" data-testid="not-a-driver" onClick={leaveDriver}>Not a driver? Go back</button>
          </section>
        ) : null}

        {step === "identity" ? (
          <section className="panel stack onboard-step" aria-labelledby="step-title" data-testid="step-identity">
            <p className="eyebrow">Step 3 of 4</p>
            <h2 id="step-title" ref={headingRef} tabIndex={-1}>Verify your identity</h2>
            <p>{driverCheck.message}</p>
            <Link
              className="button xl wide"
              to={`/verify/driver?next=${encodeURIComponent(initialRole === "driver" ? "/driver" : "/start")}&account=${encodeURIComponent(state.wallet ?? "")}`}
              data-testid="kyc-driver-go-online"
              data-kyc-gate="driver-go-online"
            >
              Verify your identity
            </Link>
            <button className="link-button" type="button" data-testid="not-a-driver" onClick={leaveDriver}>Not a driver? Go back</button>
          </section>
        ) : null}

        {step === "meter" ? (
          <section className="panel stack onboard-step" aria-labelledby="step-title" data-testid="step-meter">
            <p className="eyebrow">Step 4 of 4</p>
            <h2 id="step-title" ref={headingRef} tabIndex={-1}>Set up this phone</h2>
            <MeterSetup clients={clients} onReady={() => { update({ meterReady: true }); navigate("/driver"); }} />
            <button className="link-button" type="button" data-testid="not-a-driver" onClick={leaveDriver}>Not a driver? Go back</button>
          </section>
        ) : null}

        {step === "done" && driving ? (
          <section className="panel stack onboard-step" aria-labelledby="step-title" data-testid="step-done">
            <h2 id="step-title" ref={headingRef} tabIndex={-1}>You&apos;re set up to drive</h2>
            <p>Open the meter. It stays off until your identity check is confirmed.</p>
            <Link className="button xl wide" to="/driver" data-testid="onboard-finish">Open the meter</Link>
          </section>
        ) : null}

        {step === "done" && !driving && state.card ? (
          <section className="panel stack onboard-step onboard-done" aria-labelledby="step-title" data-testid="step-done">
            <h2 id="step-title" ref={headingRef} tabIndex={-1}>You&apos;re ready to ride</h2>
            <PassFace
              tier="silver"
              name={state.holder?.trim() || "KwanPass rider"}
              balance={balance === null ? null : formatMoney(balance).replace("GHS ", "")}
              last4={state.card}
            />
            <p><span className="basic-badge" data-testid="tier-basic">Basic</span></p>
            <p>Bus and train share a {limit} limit each day.</p>
            {state.cardTx ? <p className="hint">Card {state.card} <TxLink hash={state.cardTx} /></p> : null}
            <Link className="button xl wide" to="/card" onClick={finish} data-testid="onboard-finish">Open my card</Link>
          </section>
        ) : null}

        {bad ? <StatePanel kind="other" text={bad} title={bad.includes("Nothing was created") ? "Passkey needs the hosted site" : bad.includes("Passkey setup was cancelled") ? "Passkey cancelled" : bad.includes("Nothing was charged") ? "Signature cancelled" : "Check that step"} /> : null}
      </div>
    </Shell>
  );
}
