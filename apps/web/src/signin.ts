import { useCallback, useEffect, useState } from "react";
import type { KwanpassClients } from "@kwanpass/clients";
import { classifyError, type NoticeKind } from "./human";
import { connectWallet, disconnectWallet } from "./wallet";

/** Who signs on a Driver or Ops page: a passkey smart account, or an external Stellar wallet. */
export interface Signer {
  kind: "passkey" | "wallet";
  address: string;
}

const key = (role: string) => `kwanpass.signin.${role}`;

function remember(role: string, kind: Signer["kind"] | null) {
  try {
    if (kind) localStorage.setItem(key(role), kind);
    else localStorage.removeItem(key(role));
  } catch {
    // Private mode: the sign-in still works for this visit.
  }
}

function lastKind(role: string): Signer["kind"] | null {
  try {
    const value = localStorage.getItem(key(role));
    return value === "passkey" || value === "wallet" ? value : null;
  } catch {
    return null;
  }
}

/**
 * Sign-in state for a role page. A passkey session is restored silently when this role
 * last used one. The passkey kit (and its WebAuthn code) loads only when it's needed.
 */
export function useSignIn(clients: KwanpassClients | null, role: "driver" | "ops" | "rider") {
  const [signer, setSigner] = useState<Signer | null>(null);
  const [busy, setBusy] = useState<"passkey" | "create" | "wallet" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [failure, setFailure] = useState<NoticeKind | null>(null);
  const [noPasskey, setNoPasskey] = useState(false);
  const passkeyReady = Boolean(clients?.config.gateway && clients.config.smartAccount);

  useEffect(() => {
    if (!clients || !passkeyReady || lastKind(role) !== "passkey") return;
    let stop = false;
    void import("./passkey")
      .then(({ restorePasskeyWallet }) => restorePasskeyWallet(clients))
      .then((address) => {
        if (!stop && address) setSigner({ kind: "passkey", address });
      })
      .catch(() => undefined);
    return () => {
      stop = true;
    };
  }, [clients, passkeyReady, role]);

  const run = useCallback(async (what: "passkey" | "create" | "wallet", action: () => Promise<Signer | null>) => {
    setBusy(what);
    setError(null);
    setFailure(null);
    try {
      const next = await action();
      if (next) {
        setSigner(next);
        setNoPasskey(false);
        remember(role, next.kind);
      }
      return next;
    } catch (err) {
      const notice = classifyError(err);
      setFailure(notice.kind);
      setError(notice.text);
      return null;
    } finally {
      setBusy(null);
    }
  }, [role]);

  const signInPasskey = useCallback(() => run("passkey", async () => {
    if (!clients) return null;
    const { signInWithPasskey } = await import("./passkey");
    const address = await signInWithPasskey(clients);
    if (!address) {
      setNoPasskey(true);
      return null;
    }
    return { kind: "passkey", address };
  }), [clients, run]);

  const createPasskey = useCallback((name: string) => run("create", async () => {
    if (!clients) return null;
    const { createPasskeyWallet } = await import("./passkey");
    const made = await createPasskeyWallet(clients, name);
    return { kind: "passkey", address: made.contractId };
  }), [clients, run]);

  const connectExternal = useCallback(() => run("wallet", async () => ({ kind: "wallet", address: await connectWallet() })), [run]);

  const signOut = useCallback(async () => {
    const was = signer;
    setSigner(null);
    remember(role, null);
    if (was?.kind === "passkey" && clients) {
      const { disconnectPasskeyWallet } = await import("./passkey");
      await disconnectPasskeyWallet(clients).catch(() => undefined);
    } else if (was?.kind === "wallet") {
      await disconnectWallet().catch(() => undefined);
    }
    if (role === "rider") {
      const { clearLocalRiderSession } = await import("./session");
      clearLocalRiderSession();
    }
  }, [clients, role, signer]);

  return { signer, busy, error, failure, noPasskey, passkeyReady, signInPasskey, createPasskey, connectExternal, signOut };
}

export type SignIn = ReturnType<typeof useSignIn>;
