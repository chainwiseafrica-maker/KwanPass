import { useEffect, useRef, useState } from "react";
import { decodeCardTag, explainError, formatGhs, parseCardId, parseGhs } from "@kwanpass/clients";
import { writeDemoCard } from "../demo-card";
import { bindCard, gatewayEnabled, startTopUp, topUpStatus } from "../gateway";
import { nfcSupported, watchCards } from "../nfc";
import { connectPasskeyWallet, createPasskeyWallet, disconnectPasskeyWallet, freezeCard, passkeySupported, restorePasskeyWallet, setRecoveryAddress, withdrawFromCard } from "../passkey";
import { explainRecoveryError, explainWithdrawError, parseRecoveryAddress } from "../recovery";
import { RecoveryAddressField } from "../recovery-field";
import { useClients } from "../useClients";
import { KghsNote } from "../ui";
import { Banner, Shell, TxLink } from "./Shell";
import { Scanner } from "./Scanner";

const CARD_KEY = "kwanpass.wallet.card";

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
  const [wallet, setWallet] = useState<string | null>(null);
  const [cardText, setCardText] = useState(() => localStorage.getItem(CARD_KEY) ?? "");
  const [proof, setProof] = useState("");
  const [state, setState] = useState<CardState | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ kind: "ok" | "bad" | "warn"; text: string; hash?: string } | null>(null);
  const [amount, setAmount] = useState("10.00");
  const [refund, setRefund] = useState("");
  const [recovery, setRecovery] = useState("");
  const nfcAbort = useRef<AbortController | null>(null);
  const preview = import.meta.env.DEV ? new URLSearchParams(window.location.search).get("preview") : null;
  const previewBlocked = preview === "recovery-blocked";
  const previewOpen = preview === "recovery" || previewBlocked;

  const ready = Boolean(clients && gatewayEnabled(clients) && clients.config.smartAccount);
  let card: bigint | null = null;
  try {
    card = cardText ? parseCardId(cardText) : null;
  } catch {
    card = null;
  }

  useEffect(() => {
    if (!clients || !ready || previewOpen) return;
    void restorePasskeyWallet(clients).then(setWallet);
  }, [clients, ready, previewOpen]);

  useEffect(() => {
    if (!previewOpen) return;
    const owner = "CCVRN7ZHMKUHSHXNPSYOFRMVRMX4GHEF5UGMU6DB3HF4CZMIG4AUTPED";
    setWallet(owner);
    setCardText("9001");
    setRecovery(previewBlocked ? "GD2NU6QJXVPPODWKZBEWLNM4AFAD7DDKSXEOUYWCJVXLZLY4FQBVYSAX" : "");
    setState({ balance: 42_500_000n, owner, blocked: previewBlocked });
  }, [previewOpen, previewBlocked]);

  async function refresh() {
    if (previewOpen) return;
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
    if (!previewOpen && card !== null) {
      localStorage.setItem(CARD_KEY, card.toString());
      writeDemoCard(card.toString());
    }
  }, [clients, cardText, previewOpen]);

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

  async function topUp() {
    if (!clients || card === null) return;
    parseGhs(amount);
    const popup = window.open("about:blank", "kwanpass-topup", "width=440,height=720");
    const start = await startTopUp(clients, card, amount);
    if (popup) popup.location.href = start.url;
    else window.location.href = start.url;
    for (let i = 0; i < 120; i += 1) {
      await new Promise((r) => setTimeout(r, 4000));
      const tx = await topUpStatus(clients, start.id);
      if (tx.status === "completed") {
        // The pool watcher credits the card with top_up_ref a few seconds after the anchor pays.
        await new Promise((r) => setTimeout(r, 8000));
        return { text: `Top-up of KGHS ${amount} completed through the KwanPass anchor (SEP-24).`, hash: tx.stellar_transaction_id };
      }
      if (tx.status === "error" || tx.status === "expired") throw new Error(`The top-up ended with status ${tx.status}.`);
    }
    throw new Error("The top-up is still pending. Check back in a minute.");
  }

  const mine = Boolean(wallet && state?.owner === wallet);

  return (
    <Shell role="Wallet" title="Your KwanPass wallet" lede="A passkey wallet that owns your card on Stellar. No seed phrase, no XLM needed: KwanPass sponsors the network fees.">
      {configError ? <Banner kind="bad">{configError}</Banner> : null}
      {clients && !ready ? <Banner kind="warn">Passkey wallets need the KwanPass gateway. This network config does not have one.</Banner> : null}

      <section className="panel stack" aria-labelledby="wallet-title">
        <h2 id="wallet-title">Passkey wallet</h2>
        {wallet ? (
          <>
            <p data-testid="wallet-address">
              Wallet <code>{wallet.slice(0, 6)}…{wallet.slice(-6)}</code>
            </p>
            <button className="button secondary" type="button" onClick={() => clients && void disconnectPasskeyWallet(clients).then(() => setWallet(null))}>
              Sign out on this device
            </button>
          </>
        ) : (
          <>
            {!passkeySupported() ? <Banner kind="warn">This browser does not support passkeys.</Banner> : null}
            <button className="button xl wide" type="button" data-testid="create-wallet" disabled={!ready || busy !== null} onClick={() => clients && void run("create", async () => {
              const made = await createPasskeyWallet(clients, "KwanPass rider");
              setWallet(made.contractId);
              return { text: "Wallet created with your passkey.", hash: made.hash };
            })}>
              {busy === "create" ? "Creating…" : "Create wallet with a passkey"}
            </button>
            <button className="button secondary wide" type="button" disabled={!ready || busy !== null} onClick={() => clients && void run("connect", async () => {
              setWallet(await connectPasskeyWallet(clients));
            })}>
              I already have one
            </button>
          </>
        )}
      </section>

      <section className="panel stack" aria-labelledby="card-title">
        <h2 id="card-title">Card on this phone</h2>
        <p className="hint">Use another card by entering its number. Add money from the card page.</p>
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
            <button className="button danger wide" type="button" data-testid="freeze-card" disabled={busy !== null || state?.blocked} onClick={() => clients && void run("freeze", async () => ({
              text: "Card frozen. Nobody can ride on it now. Ops can refund the balance only to the recovery address you saved.",
              hash: await freezeCard(clients, wallet!, card!),
            }))}>
              {busy === "freeze" ? "Confirm with your passkey…" : state?.blocked ? "Card is frozen" : "Freeze lost card"}
            </button>
            {state?.blocked ? (
              <p className="hint" data-testid="withdraw-blocked">A frozen card cannot move its balance. Ops refunds the whole balance to the recovery address you saved.</p>
            ) : (
              <>
                <label>
                  Move balance to my wallet (KGHS)
                  <input inputMode="decimal" value={refund} onChange={(e) => setRefund(e.target.value)} placeholder={state ? formatGhs(state.balance) : ""} />
                </label>
                <button className="button secondary wide" type="button" disabled={busy !== null || !refund} onClick={() => clients && void run("withdraw", async () => {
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

      <section className="panel stack" aria-labelledby="topup-title">
        <h2 id="topup-title">Top up with mobile money or card</h2>
        <p className="hint">Paid through the KwanPass anchor (Stellar SEP-24). The anchor sends KGHS on Stellar and your card is credited once, even if a payment notice repeats.</p>
        <label>
          Amount to add (KGHS)
          <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} data-testid="topup-amount" />
        </label>
        <button className="button xl wide" type="button" data-testid="topup-start" disabled={!ready || card === null || busy !== null} onClick={() => void run("topup", topUp)}>
          {busy === "topup" ? "Finish paying in the window…" : "Top up"}
        </button>
        <KghsNote />
      </section>

      {note ? (
        <Banner kind={note.kind}>
          {note.text} {note.hash ? <TxLink hash={note.hash} /> : null}
        </Banner>
      ) : null}
    </Shell>
  );
}
