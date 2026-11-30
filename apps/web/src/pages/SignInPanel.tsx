import { KeyRound, Wallet } from "lucide-react";
import { explorerContract } from "@kwanpass/clients/network";
import type { SignIn } from "../signin";
import { passkeySupported } from "../passkey-support";
import { Banner } from "./Shell";

function short(address: string) {
  return `${address.slice(0, 4)}…${address.slice(-4)}`;
}

/**
 * Sign-in for the Driver and Ops pages. A passkey wallet is the default: the relay pays the
 * fee, so no Stellar wallet or XLM is needed. An external Stellar wallet stays available.
 */
export function SignInPanel({
  auth,
  title,
  who,
  passkeyName,
  allowWallet = false,
}: {
  auth: SignIn;
  title: string;
  /** "driver" / "operator": used in the copy. */
  who: string;
  passkeyName: string;
  /** A Stellar wallet pays its own fee. Drivers see it on Payout only. */
  allowWallet?: boolean;
}) {
  const { signer, busy, error, noPasskey, passkeyReady } = auth;
  const headingId = `signin-${who}`;
  return (
    <section className="panel stack signin" aria-labelledby={headingId} data-testid="signin-panel">
      <h2 id={headingId}>{title}</h2>
      {signer ? (
        <>
          <div className="identity" data-testid="signed-in">
            <span className={`identity-mark ${signer.kind}`} aria-hidden="true">
              {signer.kind === "passkey" ? <KeyRound size={20} strokeWidth={2} /> : <Wallet size={20} strokeWidth={2} />}
            </span>
            <span className="identity-text">
              <strong>{signer.kind === "passkey" ? "Passkey wallet" : "Stellar wallet"}</strong>
              <a href={explorerContract(signer.address)} target="_blank" rel="noreferrer" data-testid="signer-address" translate="no">
                {short(signer.address)}
                <span className="visually-hidden"> (opens Stellar Expert)</span>
              </a>
            </span>
          </div>
          <p className="hint">
            {signer.kind === "passkey"
              ? `You confirm each ${who === "driver" ? "trip and payout" : "change"} with your passkey. KwanPass pays the network fee.`
              : "Your wallet app asks you to sign each transaction and pays the fee in XLM."}
          </p>
          <button className="button secondary" type="button" data-testid="sign-out" onClick={() => void auth.signOut()}>
            Sign out
          </button>
        </>
      ) : (
        <>
          <p className="hint">
            Use a passkey on this device: your fingerprint, face, or screen lock. No seed phrase, no XLM. KwanPass pays the network fee on Testnet.
          </p>
          {!passkeySupported() ? <Banner kind="warn">This browser can&apos;t use passkeys. Open KwanPass in Chrome, Safari, or Edge.</Banner> : null}
          {passkeyReady ? (
            noPasskey ? (
              <>
                <p className="banner warn toast" role="status">
                  <span className="toast-mark" aria-hidden="true">i</span>
                  <span>No KwanPass passkey on this device yet. Create one: it takes one confirmation.</span>
                </p>
                <button className="button xl wide" type="button" data-testid="create-passkey" disabled={busy !== null} onClick={() => void auth.createPasskey(passkeyName)}>
                  {busy === "create" ? "Creating your wallet…" : "Create a passkey wallet"}
                </button>
              </>
            ) : (
              <button className="button xl wide" type="button" data-testid="signin-passkey" disabled={busy !== null || !passkeySupported()} onClick={() => void auth.signInPasskey()}>
                <KeyRound size={20} strokeWidth={2} aria-hidden="true" />
                {busy === "passkey" ? "Waiting for your passkey…" : "Sign in with passkey"}
              </button>
            )
          ) : (
            <Banner kind="warn">Passkey sign-in needs the KwanPass gateway, which this network config doesn&apos;t have.</Banner>
          )}
          {!noPasskey && passkeyReady ? (
            <button className="link-button" type="button" data-testid="create-passkey-link" disabled={busy !== null} onClick={() => void auth.createPasskey(passkeyName)}>
              {busy === "create" ? "Creating your wallet…" : "New here? Create a passkey wallet"}
            </button>
          ) : null}
          {allowWallet ? (
            <button className="button secondary wide" type="button" data-testid="signin-wallet" disabled={busy !== null} onClick={() => void auth.connectExternal()}>
              {busy === "wallet" ? "Opening wallets…" : "Use a Stellar wallet instead"}
            </button>
          ) : null}
        </>
      )}
      {error ? <Banner kind="bad">{error}</Banner> : null}
    </section>
  );
}
