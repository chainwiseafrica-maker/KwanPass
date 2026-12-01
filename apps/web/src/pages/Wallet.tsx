import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { decodeCardTag, explainError, explorerTx, formatGhs, parseCardId, parseGhs } from "@kwanpass/clients";
import { writeDemoCard } from "../demo-card";
import { bindCard, gatewayEnabled, issueCard, listWalletCards, noteCardFreeze, ownerUnfreezeCard, replaceLostCard, type WalletCardRow } from "../gateway";
import { nfcSupported, watchCards } from "../nfc";
import { connectPasskeyWallet, createPasskeyWallet, disconnectPasskeyWallet, freezeCard, passkeySupported, restorePasskeyWallet, setRecoveryAddress, withdrawFromCard } from "../passkey";
import { clearLocalRiderSession } from "../session";
import { explainRecoveryError, explainWithdrawError, parseRecoveryAddress } from "../recovery";
import { RecoveryAddressField } from "../recovery-field";
import { useClients } from "../useClients";
import { Banner, Shell, TxLink } from "./Shell";
import { riderRecord } from "../kyc-client";
import { riderCashOutHook } from "../kyc-flow";
import { requireKyc } from "../kyc";
import { KycStatus } from "../kyc-ui";
import { Scanner } from "./Scanner";

const CARD_KEY = "kwanpass.wallet.card";

function walletCheckTo(card: bigint, account?: string | null): string | undefined {
  const gate = requireKyc("rider-first-topup", { card: card.toString(), amountGhs: "20.00", account: account ?? undefined });
  if (gate.status === "verified" || !gate.to) return undefined;
  return `${gate.to}?next=/wallet&card=${card.toString()}`;
}

/** Newest first: prefer audit `at`, then keep gateway list order reversed. */
function orderWalletCards(rows: WalletCardRow[]): WalletCardRow[] {
  return rows.slice().sort((a, b) => {
    const atA = a.at ? Date.parse(a.at) : 0;
    const atB = b.at ? Date.parse(b.at) : 0;
    if (atA !== atB) return atB - atA;
    return b.card.localeCompare(a.card);
  });
}

interface CardState {
  balance: bigint;
  owner: string | null;
  blocked: boolean;
}

/**
 * The rider's own wallet: a passkey smart account (Smart Account Kit) that owns
 * the card on-chain. Linking needs the proof printed on / written to the card.
 * Freeze and refund are signed by the rider's passkey; top-ups go through the
 * KwanPass SEP-24 anchor. The relay sponsors every fee.
 */
export function WalletPage() {
  const { clients, error: configError } = useClients();
  const navigate = useNavigate();
  const [wallet, setWallet] = useState<string | null>(null);
  const [sessionProbe, setSessionProbe] = useState(false);
  const [cardText, setCardText] = useState(() => localStorage.getItem(CARD_KEY) ?? "");
  const [proof, setProof] = useState("");
  const [state, setState] = useState<CardState | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ kind: "ok" | "bad" | "warn"; text: string; hash?: string } | null>(null);
  const [refund, setRefund] = useState("");
  const [recovery, setRecovery] = useState("");
  const [walletCards, setWalletCards] = useState<WalletCardRow[]>([]);
  const [cardsReady, setCardsReady] = useState(false);
  const [cardsEpoch, setCardsEpoch] = useState(0);
  const [replaceReceipt, setReplaceReceipt] = useState<{ newCard: string; hash: string } | null>(null);
  const nfcAbort = useRef<AbortController | null>(null);
  const listedFor = useRef<string | null>(null);

  const ready = Boolean(clients && gatewayEnabled(clients) && clients.config.smartAccount);
  let card: bigint | null = null;
  try {
    card = cardText ? parseCardId(cardText) : null;
  } catch {
    card = null;
  }

  useEffect(() => {
    if (!clients || !ready) return;
    let stop = false;
    // Defer the status line so a fast restore never flashes "Opening your passkey…".
    const show = window.setTimeout(() => { if (!stop) setSessionProbe(true); }, 250);
    const giveUp = window.setTimeout(() => { if (!stop) setSessionProbe(false); }, 1200);
    void restorePasskeyWallet(clients)
      .then((address) => { if (!stop) setWallet(address); })
      .catch(() => undefined)
      .finally(() => {
        window.clearTimeout(show);
        window.clearTimeout(giveUp);
        if (!stop) setSessionProbe(false);
      });
    return () => {
      stop = true;
      window.clearTimeout(show);
      window.clearTimeout(giveUp);
    };
  }, [clients, ready]);

  // R5-6: a leftover card from another rider must not stick after this wallet signs in.
  useEffect(() => {
    if (!clients || !wallet || card === null) return;
    let stop = false;
    void clients.fare.owner_of({ card })
      .then((row) => {
        if (stop) return;
        const owner = row.result ?? null;
        if (owner && owner !== wallet) {
          setCardText("");
          setState(null);
          setProof("");
          try {
            localStorage.removeItem(CARD_KEY);
          } catch {
            // Private mode.
          }
        }
      })
      .catch(() => undefined);
    return () => { stop = true; };
  }, [clients, wallet, card]);

  async function signOutDevice() {
    if (clients) await disconnectPasskeyWallet(clients).catch(() => undefined);
    clearLocalRiderSession();
    setWallet(null);
    setCardText("");
    setState(null);
    setProof("");
  }

  async function signInExisting() {
    if (!clients) return;
    clearLocalRiderSession();
    setCardText("");
    setState(null);
    setProof("");
    setNote({ kind: "warn", text: "Waiting for your passkey…" });
    setWallet(await connectPasskeyWallet(clients));
  }

  async function signInCreate() {
    if (!clients) return;
    clearLocalRiderSession();
    setCardText("");
    setState(null);
    setProof("");
    setNote({ kind: "warn", text: "Waiting for your passkey…" });
    const made = await createPasskeyWallet(clients, "KwanPass rider");
    setWallet(made.contractId);
    return { text: "Wallet created with your passkey.", hash: made.hash };
  }

  async function refresh() {
    if (!clients || card === null) return;
    try {
      const [balance, owner, blocked] = await Promise.all([
        clients.fare.balance({ card }),
        clients.fare.owner_of({ card }),
        clients.fare.card_blocked({ card }),
      ]);
      setState({ balance: BigInt(balance.result), owner: owner.result ?? null, blocked: Boolean(blocked.result) });
    } catch (error) {
      setNote({ kind: "bad", text: explainError(error) });
    }
  }

  useEffect(() => {
    void refresh();
    if (card !== null) {
      localStorage.setItem(CARD_KEY, card.toString());
      writeDemoCard(card.toString());
    }
  }, [clients, cardText]);

  // B4-3: one stable list after the wallet is known. Do not re-fetch on every cardText change
  // (that reordered the chips under the user). Newest first; skeleton until ready.
  useEffect(() => {
    if (!clients || !wallet) {
      setWalletCards([]);
      setCardsReady(!sessionProbe && !wallet);
      listedFor.current = null;
      return;
    }
    let stop = false;
    setCardsReady(false);
    const seed = (() => {
      try {
        return localStorage.getItem(CARD_KEY) || undefined;
      } catch {
        return undefined;
      }
    })();
    void listWalletCards(clients, wallet, seed)
      .then((res) => {
        if (stop) return;
        const rows = res.cards.slice();
        if (seed && !rows.some((row) => row.card === seed)) {
          rows.push({ card: seed, status: "active", replaced_by: null, frozen_by: null, reason: null, at: null });
        }
        const ordered = orderWalletCards(rows);
        setWalletCards(ordered);
        listedFor.current = wallet;
        const current = (() => {
          try {
            return localStorage.getItem(CARD_KEY);
          } catch {
            return null;
          }
        })();
        if (!current) {
          const first = ordered.find((row) => row.status !== "replaced");
          if (first) selectCard(first.card);
        } else if (ordered.some((row) => row.card === current && row.status !== "replaced")) {
          // Keep the user's selection; do not jump to another card after a late fetch.
        } else {
          const first = ordered.find((row) => row.status !== "replaced");
          if (first) selectCard(first.card);
        }
      })
      .catch(() => {
        if (stop) return;
        setWalletCards(seed
          ? [{ card: seed, status: "active", replaced_by: null, frozen_by: null, reason: null, at: null }]
          : []);
        listedFor.current = wallet;
      })
      .finally(() => {
        if (!stop) setCardsReady(true);
      });
    return () => { stop = true; };
  }, [clients, wallet, cardsEpoch, sessionProbe]);

  function selectCard(next: string) {
    setCardText(next);
    writeDemoCard(next);
    try {
      localStorage.setItem(CARD_KEY, next);
    } catch {
      // Private mode.
    }
  }

  async function run(label: string, action: () => Promise<{ text: string; hash?: string } | void>) {
    setBusy(label);
    setNote(null);
    try {
      const done = await action();
      if (done) setNote({ kind: "ok", ...done });
      await refresh();
    } catch (error) {
      setNote({ kind: "bad", text: error instanceof Error ? error.message : String(error) });
    } finally {
      setBusy(null);
    }
  }

  function applyTag(text: string) {
    try {
      const tag = decodeCardTag(text);
      setCardText(tag.card.toString());
      if (tag.proof) setProof(tag.proof);
      setNote({ kind: "ok", text: tag.proof ? `Card ${tag.card} read with its link code.` : `Card ${tag.card} read. Enter the link code from the card to link it.` });
    } catch (error) {
      setNote({ kind: "bad", text: error instanceof Error ? error.message : "Unreadable card." });
    }
  }

  async function readNfc() {
    nfcAbort.current?.abort();
    const controller = new AbortController();
    nfcAbort.current = controller;
    try {
      await watchCards(
        (text) => {
          applyTag(text);
          controller.abort();
        },
        (message) => setNote({ kind: "warn", text: message }),
        controller.signal,
      );
      setNote({ kind: "warn", text: "Hold your KwanPass card to the back of the phone." });
    } catch (error) {
      setNote({ kind: "bad", text: error instanceof Error ? error.message : "NFC did not start." });
    }
  }

  const mine = Boolean(wallet && state?.owner === wallet);

  return (
    <Shell role="Wallet" title="Your KwanPass wallet" lede="Signs you in and owns the card. Not for tapping or top-up.">
      {configError ? <Banner kind="bad">{configError}</Banner> : null}
      {clients && !ready ? <Banner kind="warn">A passkey needs the KwanPass service. This network config does not have one.</Banner> : null}

      <section className="panel stack" aria-labelledby="wallet-title">
        <h2 id="wallet-title">Passkey</h2>
        <p className="hint">This signs you in on this phone and proves you own the card. It is not the number you tap.</p>
        {sessionProbe ? (
          <p role="status" data-testid="wallet-session-probe">Opening your passkey…</p>
        ) : wallet ? (
          <>
            <p data-testid="wallet-address">
              Wallet <code>{wallet.slice(0, 6)}…{wallet.slice(-6)}</code>
            </p>
            <button className="button secondary" type="button" data-testid="wallet-sign-out" onClick={() => void signOutDevice()}>
              Sign out on this device
            </button>
          </>
        ) : (
          <>
            {!passkeySupported() ? <Banner kind="warn">This browser does not support passkeys.</Banner> : null}
            <button className="button xl wide" type="button" data-testid="create-wallet" disabled={!ready || busy !== null} onClick={() => void run("create", () => signInCreate())}>
              {busy === "create" ? "Waiting for your passkey…" : "Create a passkey"}
            </button>
            <button className="button secondary wide" type="button" disabled={!ready || busy !== null} onClick={() => void run("connect", async () => { await signInExisting(); })}>
              {busy === "connect" ? "Waiting for your passkey…" : "I already have a passkey"}
            </button>
          </>
        )}
      </section>

      <section className="panel stack" aria-labelledby="card-title">
        <h2 id="card-title">Card</h2>
        <p className="hint">This is the number you tap. Balance and top-up live on the card page.</p>
        {card === null ? (
          <section className="stack empty empty-next" data-testid="wallet-no-card">
            <p>No card linked on this phone yet. Get a card first, then come back to link it to this passkey.</p>
            <Link className="button secondary wide" to="/start">Get your card</Link>
          </section>
        ) : null}
        <label>
          Card number
          <input inputMode="numeric" value={cardText} onChange={(e) => setCardText(e.target.value.trim())} data-testid="wallet-card" />
        </label>
        <div className="chips">
          {nfcSupported() ? (
            <button className="button secondary" type="button" onClick={() => void readNfc()}>Read card with NFC</button>
          ) : null}
          <Scanner onResult={applyTag} />
        </div>
        {card !== null ? <KycStatus customer={riderRecord(card.toString(), { account: wallet ?? undefined })} checkTo={walletCheckTo(card, wallet)} /> : null}
        {state && card !== null ? (
          <dl className="stack">
            <div><dt>Balance</dt><dd data-testid="wallet-balance">KGHS {formatGhs(state.balance)}</dd></div>
            <div><dt>Owner</dt><dd>{state.owner ? (state.owner === wallet ? "This wallet" : `${state.owner.slice(0, 6)}…`) : "Not linked"}</dd></div>
            <div><dt>Status</dt><dd>{state.blocked ? "Frozen" : "Active"}</dd></div>
          </dl>
        ) : null}

        {wallet && card !== null && !mine ? (
          <>
            <label>
              Link code (on the card or its NFC tag)
              <input value={proof} onChange={(e) => setProof(e.target.value.trim().toLowerCase())} placeholder="32 characters" data-testid="wallet-proof" />
            </label>
            <button className="button wide" type="button" data-testid="link-card" disabled={busy !== null || proof.length !== 32} onClick={() => clients && void run("link", async () => {
              const res = await bindCard(clients, card!, wallet!, proof);
              return { text: `Card ${card} now belongs to your wallet.`, hash: res.hash };
            })}>
              {busy === "link" ? "Linking…" : "Link this card to my wallet"}
            </button>
          </>
        ) : null}

        {mine && card !== null ? (
          <>
            <RecoveryAddressField
              value={recovery}
              blocked={Boolean(state?.blocked)}
              busy={busy === "recovery"}
              locked={busy !== null}
              onChange={setRecovery}
              onSave={() => clients && void run("recovery", async () => {
                const address = parseRecoveryAddress(recovery);
                try {
                  const hash = await setRecoveryAddress(clients, wallet!, card!, address);
                  return { text: `Recovery address saved. Ops can refund only to ${address.slice(0, 4)}…${address.slice(-4)}.`, hash };
                } catch (error) {
                  throw new Error(explainRecoveryError(error), { cause: error });
                }
              })}
            />
            <div className="stack" data-testid="card-switcher">
              <p className="hint">Your cards (max 5)</p>
              {!cardsReady ? (
                <div role="status" aria-busy="true" aria-label="Loading your cards" data-testid="cards-skeleton">
                  <div className="skeleton-line" />
                  <div className="skeleton-line" />
                </div>
              ) : (
              <div className="row wrap">
                {walletCards.map((row) => (
                  <button
                    key={row.card}
                    type="button"
                    className={`button ${cardText === row.card ? "" : "secondary"}`}
                    aria-pressed={cardText === row.card}
                    disabled={busy !== null || row.status === "replaced"}
                    onClick={() => selectCard(row.card)}
                  >
                    ···{row.card.slice(-4)}{row.status === "replaced" ? " (replaced)" : (row.frozen_by || (state?.blocked && row.card === cardText)) ? " (frozen)" : ""}
                  </button>
                ))}
              </div>
              )}
              <button
                className="button secondary wide"
                type="button"
                data-testid="add-card"
                disabled={busy !== null || !cardsReady || walletCards.filter((row) => row.status !== "replaced").length >= 5}
                onClick={() => clients && void run("add-card", async () => {
                  const res = await issueCard(clients, wallet!, true);
                  selectCard(res.card);
                  setCardsEpoch((n) => n + 1);
                  return { text: `New card ${res.card} is ready.`, hash: res.hash };
                })}
              >
                {busy === "add-card" ? "Issuing…" : "Add another card"}
              </button>
              <button
                className="button danger wide"
                type="button"
                data-testid="replace-card"
                disabled={busy !== null || !cardsReady}
                onClick={() => clients && void run("replace", async () => {
                  const pool = clients.config.accounts.pool;
                  await setRecoveryAddress(clients, wallet!, card!, pool);
                  const blocked = Boolean((await clients.fare.card_blocked({ card: card! })).result);
                  if (!blocked) await freezeCard(clients, wallet!, card!);
                  await noteCardFreeze(clients, wallet!, card!, "owner", "lost — replace").catch(() => undefined);
                  const res = await replaceLostCard(clients, wallet!, card!, "lost");
                  selectCard(res.new_card);
                  setReplaceReceipt({ newCard: res.new_card, hash: res.credit_hash || res.bind_hash });
                  setCardsEpoch((n) => n + 1);
                  return {
                    text: `Replaced. New card ${res.new_card}. Old card ${res.old_card} stays blocked. Moved GHS ${(Number(res.moved) / 10_000_000).toFixed(2)}.`,
                    hash: res.credit_hash || res.bind_hash,
                  };
                })}
              >
                {busy === "replace" ? "Confirm with your passkey…" : "Report lost and replace"}
              </button>
              {replaceReceipt ? (
                <p className="hint" data-testid="replace-receipt">
                  New card {replaceReceipt.newCard}.{" "}
                  <a href={explorerTx(replaceReceipt.hash)} target="_blank" rel="noreferrer">View on Stellar Expert</a>
                </p>
              ) : null}
            </div>
            <button className="button danger wide" type="button" data-testid="freeze-card" disabled={busy !== null || state?.blocked} onClick={() => clients && void run("freeze", async () => {
              const hash = await freezeCard(clients, wallet!, card!);
              await noteCardFreeze(clients, wallet!, card!, "owner", "owner freeze").catch(() => undefined);
              return {
                text: "Card frozen. Nobody can ride on it now. You can unfreeze it here if you froze it yourself, or report it lost to replace it.",
                hash,
              };
            })}>
              {busy === "freeze" ? "Confirm with your passkey…" : state?.blocked ? "Card is frozen" : "Freeze lost card"}
            </button>
            {state?.blocked ? (
              <>
                <button
                  className="button wide"
                  type="button"
                  data-testid="owner-unfreeze"
                  disabled={busy !== null}
                  onClick={() => clients && void run("unfreeze", async () => {
                    const res = await ownerUnfreezeCard(clients, wallet!, card!);
                    return { text: "Card unfrozen. You can ride and top up again.", hash: res.hash };
                  })}
                >
                  {busy === "unfreeze" ? "Unfreezing…" : "Unfreeze my card"}
                </button>
                <p className="hint" data-testid="withdraw-blocked">
                  A frozen card cannot move its balance itself. Unfreeze if you froze it, or replace it to move the balance onto a new card. An operator freeze for fraud can only be lifted by an operator.
                </p>
              </>
            ) : (
              <>
                <label>
                  Move balance to my wallet (KGHS)
                  <input inputMode="decimal" value={refund} onChange={(e) => setRefund(e.target.value)} placeholder={state ? formatGhs(state.balance) : ""} />
                </label>
                <button className="button secondary wide" type="button" disabled={busy !== null || !refund} onClick={() => clients && void run("withdraw", async () => {
                  const gate = riderCashOutHook(riderRecord(card!.toString(), { account: wallet ?? undefined }), refund);
                  if (!gate.allow) {
                    navigate(`${gate.to}?next=/wallet&card=${card!.toString()}`);
                    return;
                  }
                  try {
                    const hash = await withdrawFromCard(clients, wallet!, card!, parseGhs(refund));
                    return { text: `Moved KGHS ${refund} from the card to your wallet.`, hash };
                  } catch (error) {
                    throw new Error(explainWithdrawError(error), { cause: error });
                  }
                })}>
                  {busy === "withdraw" ? "Confirm with your passkey…" : "Move to wallet"}
                </button>
              </>
            )}
          </>
        ) : null}
      </section>

      <p className="hint">Top-up and tap stay on the card page. This page is for ownership, freeze, and recovery.</p>
      <Link className={wallet && !(card !== null && !mine) ? "button wide" : "button secondary wide"} to="/card#top-up">Open your card</Link>

      {note ? (
        <Banner kind={note.kind}>
          {note.text} {note.hash ? <TxLink hash={note.hash} /> : null}
        </Banner>
      ) : null}
    </Shell>
  );
}
