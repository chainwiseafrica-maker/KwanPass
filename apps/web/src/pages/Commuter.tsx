import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import {
  ECONOMICS,
  KYC_DEMO_LIMITS,
  MAX_HISTORY_DAYS,
  utcMidnightMs,
  encodeCardChallenge,
  loadHistory,
  parseCardId,
  readBalance,
  readCfg,
  readSpentToday,
  type HistoryEntry,
} from "@kwanpass/clients";
import { GatewayError, gatewayEnabled, listWalletCards, type WalletCardRow } from "../gateway";
import { DEMO_CARD_EVENT, readDemoCard, writeDemoCard } from "../demo-card";
import { useClients } from "../useClients";
import { formatKghs, formatMoney, formatWhen, formatHero } from "../display";
import { Modal, SheetFrame, WakeNotice, useWake, wakeMessage } from "../feedback";
import { useTilt } from "../motion";
import { loadOnboarding } from "../onboarding";
import { PassFace } from "../PassFace";
import { maskCardNumber, parseCardTier } from "../pass";
import { restorePasskeyWallet } from "../passkey";
import { CapMeter, Glyph, KghsNote } from "../ui";
import { Banner, Shell, TxDetail, TxLink } from "./Shell";
import { TripHistory, entryLabel, glyphFor } from "./TripHistory";
import { signal } from "../signal";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { riderRecord } from "../kyc-client";
import { requireKyc } from "../kyc";
import { KycStatus } from "../kyc-ui";
import { TestPaymentNote } from "./TestPayment";
import { PendingTx } from "./StatePanel";
import { useTopUp } from "../useTopUp";

const WALLET_CARD_KEY = "kwanpass.wallet.card";

function storedCardText(): string {
  try {
    return readDemoCard() || localStorage.getItem(WALLET_CARD_KEY) || "";
  } catch {
    return "";
  }
}

function parseStoredCard(text: string): bigint | null {
  try {
    return text ? parseCardId(text) : null;
  } catch {
    return null;
  }
}

/** B2-7b: chips come from the same per-top-up limit the server enforces. */
const TOPUP_LIMIT = Number(KYC_DEMO_LIMITS.rider.topUpGhs);
const TOPUP_CHIP_CANDIDATES = ["10", "20", "50", "100"];
const amounts = TOPUP_CHIP_CANDIDATES.filter((value) => Number(value) <= TOPUP_LIMIT);
const TOPUP_GHS_KEY = "kwanpass.topup.ghs";

function initialTopUpGhs(params: URLSearchParams): string {
  const fromUrl = params.get("amount");
  if (fromUrl && amounts.includes(fromUrl)) return fromUrl;
  try {
    const saved = sessionStorage.getItem(TOPUP_GHS_KEY);
    if (saved && amounts.includes(saved)) return saved;
  } catch {
    // Private mode.
  }
  return amounts[0] ?? "10";
}

export function CommuterPage() {
  const { clients, error: configError } = useClients();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [card, setCard] = useState<bigint | null>(() => parseStoredCard(storedCardText()));
  const [walletCards, setWalletCards] = useState<WalletCardRow[]>([]);
  const [walletCardsReady, setWalletCardsReady] = useState(false);
  const [nonce, setNonce] = useState("");
  const [balance, setBalance] = useState<bigint | null>(null);
  const [balanceError, setBalanceError] = useState<string | null>(null);
  const [spent, setSpent] = useState<bigint | null>(null);
  const [dailyCap, setDailyCap] = useState<bigint>(ECONOMICS.dailyCap);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [past, setPast] = useState<HistoryEntry[]>([]);
  const [historyReady, setHistoryReady] = useState(() => parseStoredCard(storedCardText()) === null);
  const [earlierLoading, setEarlierLoading] = useState(false);
  const tiltRef = useTilt();
  const [pressed, setPressed] = useState(false);
  const [pulse, setPulse] = useState(0);
  const [celebrate, setCelebrate] = useState(false);
  const [qr, setQr] = useState("");
  const [ghs, setGhs] = useState(() => initialTopUpGhs(params));
  const [message, setMessage] = useState<string | null>(null);
  const [bad, setBad] = useState<string | null>(null);
  const [showQr, setShowQr] = useState(false);
  const [topUpSheet, setTopUpSheet] = useState(false);
  const [selected, setSelected] = useState<HistoryEntry | null>(null);
  const topup = useTopUp(clients, card?.toString() ?? null);
  const pending = Boolean(topup.pending);
  const confirmed = Boolean(topup.credit);
  const creditedGhs = topup.credit ? formatHero(BigInt(topup.credit.amount)) : null;
  const txHash = topup.credit?.hash ?? null;
  const [passkeyWallet, setPasskeyWallet] = useState<string | null>(null);
  const [blocked, setBlocked] = useState(false);
  // B3-4: hold the metal face until balance (or error) lands, so a stale last-4 does not flash.
  const faceReady = card === null || balance !== null || Boolean(balanceError);
  const balanceSlow = useWake(card !== null && balance === null && !balanceError);
  const showTopUpWait = pending && !confirmed;
  const paymentSlow = useWake(showTopUpWait, 2000);

  function adoptCard(next: bigint) {
    setCard(next);
    setBalance(null);
    setSpent(null);
    setHistory([]);
    setPast([]);
    setHistoryReady(false);
    const text = next.toString();
    writeDemoCard(text);
    try {
      localStorage.setItem(WALLET_CARD_KEY, text);
    } catch {
      // Private mode.
    }
  }

  const payload = useMemo(() => (card !== null && nonce ? encodeCardChallenge(card, nonce) : ""), [card, nonce]);

  useEffect(() => {
    if (!showQr || card === null) return;
    const bytes = new Uint8Array(8);
    crypto.getRandomValues(bytes);
    setNonce(Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(""));
  }, [showQr, card]);

  useEffect(() => {
    if (!payload) {
      setQr("");
      return;
    }
    QRCode.toDataURL(payload, { margin: 4, width: 520 }).then(setQr).catch(() => setQr(""));
  }, [payload]);

  useEffect(() => {
    if (!clients || !gatewayEnabled(clients) || !clients.config.smartAccount) {
      setPasskeyWallet(null);
      setWalletCards([]);
      setWalletCardsReady(true);
      return;
    }
    let cancelled = false;
    void restorePasskeyWallet(clients)
      .then(async (id) => {
        if (cancelled) return;
        setPasskeyWallet(id);
        if (!id) {
          setWalletCards([]);
          setWalletCardsReady(true);
          return;
        }
        const seed = card?.toString() || storedCardText() || undefined;
        try {
          const res = await listWalletCards(clients, id, seed);
          if (cancelled) return;
          const rows = res.cards.slice();
          if (seed && !rows.some((row) => row.card === seed)) {
            rows.push({ card: seed, status: "active", replaced_by: null, frozen_by: null, reason: null, at: null });
          }
          setWalletCards(rows);
          const match = rows.find((row) => row.status !== "replaced" && seed && row.card === seed);
          const first = rows.find((row) => row.status !== "replaced");
          const pick = match ?? first;
          if (pick && (!card || pick.card !== card.toString())) adoptCard(parseCardId(pick.card));
        } catch {
          if (!cancelled) {
            setWalletCards(seed
              ? [{ card: seed, status: "active", replaced_by: null, frozen_by: null, reason: null, at: null }]
              : []);
          }
        } finally {
          if (!cancelled) setWalletCardsReady(true);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPasskeyWallet(null);
          setWalletCards([]);
          setWalletCardsReady(true);
        }
      });
    return () => { cancelled = true; };
  }, [clients]);

  useEffect(() => {
    if (card === null) {
      setHistory([]);
      setPast([]);
      setBalance(null);
      setSpent(null);
      setHistoryReady(true);
      return;
    }
    if (!clients) return;
    let cancelled = false;
    readCfg(clients).then((cfg) => { if (!cancelled) setDailyCap(cfg.daily_cap); }).catch(() => undefined);
    const refresh = () => {
      readBalance(clients, card)
        .then((value) => { if (!cancelled) { setBalance(value); setBalanceError(null); } })
        .catch(() => { if (!cancelled) setBalanceError("Balance is unavailable right now. The card number is still valid."); });
      clients.fare.card_blocked({ card })
        .then((row) => { if (!cancelled) setBlocked(Boolean(row.result)); })
        .catch(() => { if (!cancelled) setBlocked(false); });
      readSpentToday(clients, card)
        .then((value) => { if (!cancelled) setSpent(value); })
        .catch(() => { if (!cancelled) setSpent(null); });
      loadHistory(clients, card)
        .then((entries) => { if (!cancelled) { setHistory(entries); setHistoryReady(true); } })
        .catch(() => { if (!cancelled) setHistoryReady(true); });
    };
    refresh();
    const timer = window.setInterval(refresh, 12000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [clients, card]);

  // Earlier days are read once per card, not on the 12 s poll. The poll keeps today fresh.
  useEffect(() => {
    if (!clients || card === null) return;
    let cancelled = false;
    setPast([]);
    setEarlierLoading(true);
    const midnight = utcMidnightMs(Date.now());
    // Wait for first paint to settle so the balance and today's trips are not competing with
    // a few dozen range reads on a slow phone.
    const start = () => {
      loadHistory(clients, card, Date.now(), MAX_HISTORY_DAYS)
        .then((entries) => { if (!cancelled) setPast(entries.filter((entry) => Date.parse(entry.at) < midnight)); })
        .catch(() => undefined)
        .finally(() => { if (!cancelled) setEarlierLoading(false); });
    };
    const timer = window.setTimeout(start, 1500);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [clients, card]);

  function presentCard() {
    setPressed(true);
    setPulse((value) => value + 1);
    window.setTimeout(() => setPressed(false), 1200);
  }

  useEffect(() => {
    const onCard = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail;
      if (!detail) return;
      try {
        adoptCard(parseCardId(detail));
      } catch {
        // The drawer keeps the typed value until it is a card number.
      }
    };
    window.addEventListener(DEMO_CARD_EVENT, onCard);
    return () => window.removeEventListener(DEMO_CARD_EVENT, onCard);
  }, []);

  // SEP-24 completes only when the watcher reports the exact credit for this payment and card.
  useEffect(() => {
    if (!topup.credit || !clients || card === null) return;
    let cancelled = false;
    signal("ok");
    setTopUpSheet(true);
    setCelebrate(true);
    const celebrateTimer = window.setTimeout(() => setCelebrate(false), 1700);
    setMessage(`Added GHS ${formatHero(BigInt(topup.credit.amount))}.`);
    void readBalance(clients, card)
      .then((value) => { if (!cancelled) setBalance(value); })
      .catch(() => undefined);
    void loadHistory(clients, card)
      .then((entries) => { if (!cancelled) setHistory(entries); })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      window.clearTimeout(celebrateTimer);
    };
  }, [topup.credit, clients, card]);

  useEffect(() => {
    if (topup.error) {
      setBad(topup.error);
      setMessage(null);
    }
  }, [topup.error]);

  async function topUp() {
    if (!clients || card === null) return;
    const amount = Number(ghs).toFixed(2);
    const decision = requireKyc("rider-first-topup", {
      card: card.toString(),
      amountGhs: amount,
      account: passkeyWallet ?? undefined,
    });
    if (decision.status !== "verified") {
      navigate(`${decision.to}?next=/card&card=${card.toString()}&amount=${ghs}`);
      return;
    }
    setBad(null);
    setMessage(null);
    try {
      await topup.start(amount);
    } catch (error) {
      if (error instanceof GatewayError && (error.code === "verification_needed" || error.code === "verification_rejected")) {
        const again = requireKyc("rider-first-topup", {
          card: card.toString(),
          amountGhs: amount,
          account: passkeyWallet ?? undefined,
        });
        navigate(`${again.to || "/verify/rider"}?next=/card&card=${card.toString()}&amount=${ghs}`);
        return;
      }
      setBad(error instanceof Error ? error.message : "Top up failed.");
    }
  }

  function dismissTopUp() {
    topup.dismiss();
    setMessage(null);
    setBad(null);
  }

  function retryTopUp() {
    dismissTopUp();
  }

  const trips = useMemo(
    () => [...history, ...past].filter((entry) => entry.kind !== "withdraw").sort((a, b) => Date.parse(b.at) - Date.parse(a.at)),
    [history, past],
  );
  const tripsView = useLocation().pathname.endsWith("/trips");
  const tier = parseCardTier(params.get("tier"));
  const holder = loadOnboarding().holder?.trim() || "KwanPass rider";
  const gate = card === null
    ? null
    : requireKyc("rider-first-topup", {
      card: card.toString(),
      amountGhs: Number(ghs).toFixed(2),
      account: passkeyWallet ?? undefined,
    });
  const checkTo = card !== null && gate && gate.status !== "verified" && gate.to
    ? `${gate.to}?next=/card&card=${card.toString()}&amount=${ghs}`
    : undefined;

  return (
    <Shell
      crumbs={false}
      role={tripsView ? "Trips" : "Card"}
      title={tripsView ? "Trips" : "Your card"}
      lede={tripsView ? "Receipts from the last 7 days." : "Balance, top-up, and tap. Owned by your passkey once linked."}
    >
      {configError ? <Banner kind="bad">{configError}</Banner> : null}
      {card === null ? (
        <section className="panel stack empty empty-next" data-testid="no-card">
          <p className="empty-card">Balance appears after you add money</p>
          <h2>No card yet</h2>
          <p>This phone does not have a card yet. Get a card, add money, then ride. Link a passkey on Wallet when you want to freeze or recover.</p>
          <Link className="button xl wide" to="/start">Get your card</Link>
        </section>
      ) : null}
      {card !== null && !tripsView && !passkeyWallet ? (
        <p className="banner warn" role="status" data-testid="link-passkey">
          Link a passkey on Wallet to freeze or recover this card. You can still top up and ride without it.{" "}
          <Link to="/wallet">Open Wallet</Link>
        </p>
      ) : null}
      {card !== null && !tripsView ? (
      <div className="card-desk">
        <div className="stack">
          {passkeyWallet && walletCardsReady && walletCards.length > 0 ? (
            <div className="stack" data-testid="card-switcher">
              <p className="hint">Your cards</p>
              <div className="row wrap">
                {walletCards.map((row) => (
                  <button
                    key={row.card}
                    type="button"
                    className={`button ${card.toString() === row.card ? "" : "secondary"}`}
                    aria-pressed={card.toString() === row.card}
                    disabled={row.status === "replaced"}
                    onClick={() => adoptCard(parseCardId(row.card))}
                  >
                    ···{row.card.slice(-4)}
                    {row.status === "replaced" ? " (replaced)" : row.frozen_by ? " (frozen)" : ""}
                  </button>
                ))}
              </div>
              <p className="hint">Add, replace, or unfreeze a card on <Link to="/wallet">Wallet</Link>.</p>
            </div>
          ) : null}
          <div className="tilt-clip">
          <div className="pass-stage" ref={tiltRef}>
          {!faceReady ? (
            <div className="pass-present" data-testid="card-face-skeleton" role="status" aria-busy="true" aria-label="Loading balance">
              <div className="skeleton-line" />
              <div className="skeleton-line" />
            </div>
          ) : (
          <button
            type="button"
            className="pass-present"
            onClick={presentCard}
            aria-label={`${holder}, ${tier} card ending ${card.toString().slice(-4)}`}
          >
            <PassFace
              tier={tier}
              name={holder}
              balance={balanceError ? "Unavailable" : balance === null ? null : formatHero(balance)}
              last4={card.toString()}
              frozen={blocked}
              className={`${pressed ? "is-tapped is-flying" : ""}${celebrate ? " is-success" : ""}`}
            >
              <span key={pulse} className="ripple" aria-hidden="true" />
              <span className="burst" aria-hidden="true">{Array.from({ length: 12 }, (_, index) => <i key={index} />)}</span>
              <span className="pay-flash" aria-hidden="true">
                <svg className="check-svg" viewBox="0 0 72 72">
                  <circle cx="36" cy="36" r="28" />
                  <path d="M22 37 l10 10 18-22" />
                </svg>
              </span>
              <span className={`ready-chip${blocked ? " is-frozen" : ""}`} aria-hidden="true">{blocked ? "Frozen" : "Ready to tap"}</span>
              {confirmed && celebrate && creditedGhs && txHash ? (
                <span className="success-veil">+GHS {creditedGhs}</span>
              ) : null}
            </PassFace>
          </button>
          )}
          </div>
          </div>
          <p className="visually-hidden" aria-live="polite">
            {celebrate ? `Added GHS ${ghs}` : pressed ? "Card presented" : ""}
          </p>
          {balanceError ? <Banner kind="bad">{balanceError}</Banner> : null}
          {blocked ? (
            <p className="banner warn" role="status" data-testid="card-frozen">
              This card is frozen. Money can&apos;t be added. Report it lost or contact support.
            </p>
          ) : null}
          {!blocked && balance !== null && balance < ECONOMICS.busFare ? (
            <p className="banner bad low-balance" role="alert" data-testid="low-balance">
              <span className="toast-mark" aria-hidden="true">!</span>
              <span>Not enough for a bus fare ({formatMoney(ECONOMICS.busFare)}). <a href="#top-up">Top up to ride.</a></span>
            </p>
          ) : !blocked && balance !== null && balance < ECONOMICS.trainFare * 2n ? (
            <p className="banner warn low-balance" role="status" data-testid="low-balance">
              <span className="toast-mark" aria-hidden="true">i</span>
              <span>Balance is low: about {(balance / ECONOMICS.busFare).toString()} bus {balance / ECONOMICS.busFare === 1n ? "ride" : "rides"} left. <a href="#top-up">Top up</a></span>
            </p>
          ) : null}
          {card !== null && balance === null && !balanceError ? <WakeNotice show={balanceSlow} kind="balance" /> : null}
          <KycStatus customer={riderRecord(card.toString(), { account: passkeyWallet ?? undefined })} checkTo={checkTo} />
          {!blocked ? <a className="button secondary wide jump-topup" href="#top-up">Top up</a> : null}
          <button className="button secondary wide show-code" type="button" aria-expanded={showQr} aria-controls="card-code-title" onClick={() => setShowQr((value) => !value)}>
            {showQr ? "Hide card code" : "Show card code"}
          </button>
          <Modal open={showQr} onClose={() => setShowQr(false)} labelledBy="card-code-title">
            <CardCodePanel number={maskCardNumber(card.toString())} src={qr} />
          </Modal>
          {!blocked ? <CapMeter spent={spent} cap={dailyCap} /> : null}
        </div>
        <div className="stack">
          <section className="panel stack topup-panel" id="top-up">
            <h2>Top up</h2>
            {blocked ? (
              <p className="hint" data-testid="topup-frozen">
                Top-up is off while this card is frozen. Ask an operator to unblock it from the ops desk, or report it lost on Wallet.
              </p>
            ) : gate && gate.status !== "verified" ? (
              <p className="kyc-inline" data-testid="topup-kyc">{gate.message}</p>
            ) : (
              <p className="hint">
                Add money with mobile money or a card. The card credits when that payment is confirmed on-chain.
              </p>
            )}
            {!blocked ? (
            <>
            <p className="hint" data-testid="topup-limit">Up to GHS {TOPUP_LIMIT.toFixed(2)} at a time.</p>
            <div className="amounts" role="group" aria-label="Amount">
              {TOPUP_CHIP_CANDIDATES.map((amount) => {
                const over = Number(amount) > TOPUP_LIMIT;
                return (
                  <button
                    key={amount}
                    className="button secondary"
                    type="button"
                    aria-pressed={ghs === amount}
                    disabled={over}
                    title={over ? `Above the GHS ${TOPUP_LIMIT.toFixed(2)} limit` : undefined}
                    onClick={() => {
                      if (over) return;
                      setGhs(amount);
                      try {
                        sessionStorage.setItem(TOPUP_GHS_KEY, amount);
                      } catch {
                        // Private mode.
                      }
                    }}
                  >
                    <span>{amount}</span>
                    <small>GHS</small>
                  </button>
                );
              })}
            </div>
            </>
            ) : null}
            {!blocked ? (
            <button className="button xl wide" type="button" data-testid="topup" disabled={topup.busy || showTopUpWait || !gatewayEnabled(clients)} onClick={() => void topUp()}>
              {topup.busy
                ? "Starting…"
                : showTopUpWait
                  ? topup.stage === "crediting"
                    ? "Waiting for card credit…"
                    : "Waiting for payment…"
                  : `Add GHS ${ghs}`}
            </button>
            ) : null}
            {!blocked && !showTopUpWait && !topup.error ? <TestPaymentNote /> : null}
            {showTopUpWait && !topup.error ? (
              <PendingTx
                title={topup.stage === "crediting" ? "Waiting for card credit" : "Waiting for payment"}
                text={
                  paymentSlow
                    ? topup.stage === "crediting"
                      ? wakeMessage.crediting
                      : wakeMessage.payment
                    : topup.stage === "crediting"
                      ? "Paystack is done. The card credits when the watcher confirms this payment."
                      : "Finish Paystack if it is still open. The card credits when the watcher confirms it."
                }
              />
            ) : null}
            {showTopUpWait && topup.pending && !topup.error ? (
              <a href={topup.pending.url} target="_blank" rel="noreferrer">Reopen the payment window</a>
            ) : null}
            {showTopUpWait ? (
              <button className="link-button" type="button" data-testid="topup-dismiss" onClick={dismissTopUp}>
                {topup.stage === "crediting" || topup.creditWait > 0
                  ? "Balance already updated? Clear this wait"
                  : "Cancel this wait"}
              </button>
            ) : null}
            {topup.error ? (
              <button className="button secondary wide" type="button" data-testid="topup-retry" onClick={retryTopUp}>
                Try again
              </button>
            ) : null}
          </section>
          {confirmed && txHash ? (
            <SheetFrame open={topUpSheet} onClose={() => setTopUpSheet(false)} labelledBy="topup-title">
              <article className="receipt ok">
                <div className="stamp ok" aria-hidden="true">
                  <svg className="check-svg" viewBox="0 0 72 72">
                    <circle cx="36" cy="36" r="28" />
                    <path d="M22 37 l10 10 18-22" />
                  </svg>
                </div>
                <h2 id="topup-title">Added GHS {creditedGhs ?? ghs}</h2>
                <p><span className="badge">Confirmed</span></p>
                <dl>
                  <dt>Amount</dt>
                  <dd>GHS {creditedGhs ?? ghs} → {creditedGhs ?? ghs} KGHS</dd>
                  <dt>Card</dt>
                  <dd>{card?.toString()}</dd>
                </dl>
                <KghsNote />
                <TxLink hash={txHash} />
              </article>
            </SheetFrame>
          ) : null}
          {!confirmed && message && !bad ? <Banner kind="ok">{message}</Banner> : null}
          {bad ? <Banner kind="bad">{bad}</Banner> : null}
          <RecentActivity trips={trips} ready={historyReady} />
        </div>
      </div>
      ) : null}
      {tripsView ? (
          <TripHistory
            trips={card === null ? [] : trips}
            ready={card === null || historyReady}
            loadingEarlier={card !== null && earlierLoading}
            onSelect={setSelected}
            emptyTitle={card === null ? "No card yet" : undefined}
            emptyHint={card === null ? "Get a card, then rides from the last 7 days show up here." : undefined}
          />
      ) : null}
          {selected ? (
            <Modal open onClose={() => setSelected(null)} labelledBy="trip-title">
              <TxDetail
                id="trip-title"
                title={entryLabel(selected)}
                hash={selected.txHash}
                rows={tripRows(selected)}
              />
            </Modal>
          ) : null}

    </Shell>
  );
}

export function CardCodePanel({ number, src }: { number: string; src: string }) {
  return (
    <section className="card-code">
      <h2 id="card-code-title">Show this at the gate</h2>
      {src ? (
        <div className="qr">
          <img alt="" width={260} height={260} src={src} />
        </div>
      ) : (
        <p role="status">Preparing the code.</p>
      )}
      <p className="code-number">{number}</p>
      <p>This code refreshes while it is open. Hold it up for the gate to scan.</p>
    </section>
  );
}

export function RecentActivity({ trips, ready }: { trips: HistoryEntry[]; ready: boolean }) {
  const ride = trips.find((entry) => entry.kind === "bus" || entry.kind === "train" || entry.kind === "taxi");
  const shown = ride ?? trips[0] ?? null;
  return (
    <section className="panel stack recent" aria-labelledby="recent-activity">
      <h2 id="recent-activity">Recent activity</h2>
      {!ready ? (
        <div role="status" aria-live="polite" aria-busy="true" aria-label="Loading trips"><div className="skeleton-line" /></div>
      ) : shown ? (
        <div className="recent-row">
          <Glyph kind={glyphFor(shown.kind)} />
          <div>
            <strong>{entryLabel(shown)}</strong>
            <p>{formatWhen(shown.at)}</p>
          </div>
          <strong>{formatMoney(shown.amount)}</strong>
        </div>
      ) : (
        <p>No trips yet. Add money, then ride.</p>
      )}
      <Link className="button secondary" to="/card/trips">All trips</Link>
    </section>
  );
}

function tripRows(entry: HistoryEntry): Array<[string, string]> {
  const rows: Array<[string, string]> = [
    ["Amount", `${entry.kind === "topup" ? "+" : "−"}${formatMoney(entry.amount)}`],
    ["On Stellar", `${entry.kind === "topup" ? "+" : "−"}${formatKghs(entry.amount)} (1 KGHS = GHS 1)`],
    ["When", formatWhen(entry.at) || "Pending time"],
    ["Transfer discount", entry.discounted ? "Applied" : "None"],
  ];
  if (entry.card !== undefined) rows.push(["Card", entry.card.toString()]);
  if (entry.km !== undefined) rows.push(["Distance", `${entry.km} km`]);
  if (entry.metres !== undefined) rows.push(["Distance", `${(entry.metres / 1000).toFixed(2)} km`]);
  if (entry.waitSecs !== undefined) rows.push(["Waiting", `${entry.waitSecs}s`]);
  return rows;
}
