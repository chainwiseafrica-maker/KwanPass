import { explainError } from "@kwanpass/clients";

export type NoticeKind = "rejected" | "wallet-missing" | "wrong-network" | "passkey" | "pending" | "other";

/** Turn a thrown wallet or passkey error into a sentence a rider can act on. */
export function classifyError(error: unknown): { kind: NoticeKind; title: string; text: string } {
  const raw = error instanceof Error ? error.message : String(error);
  const name = error instanceof Error ? error.name : "";
  if (/invalid domain|127\.0\.0\.1|localhost is/i.test(raw)) {
    return {
      kind: "passkey",
      title: "Passkey needs the hosted site",
      text: "This browser will not create a passkey for a raw address. Open KwanPass in Chrome, Safari, or Edge on the public site, then try again. Nothing was created.",
    };
  }
  if (
    name === "NotAllowedError"
    || name === "AbortError"
    || /notallowederror|not allowed|abort|cancel|dismiss|timed out|user denied|pubkeycredparams/i.test(raw)
  ) {
    return {
      kind: "rejected",
      title: "Passkey cancelled",
      text: "Passkey setup was cancelled. You can try again.",
    };
  }
  if (/not installed|no wallet|wallet missing|freighter/i.test(raw)) {
    return {
      kind: "wallet-missing",
      title: "No wallet installed",
      text: "This device has no Stellar wallet app. Install one, or sign in with a passkey.",
    };
  }
  if (/wrong network|network mismatch|switch network|mainnet/i.test(raw)) {
    return {
      kind: "wrong-network",
      title: "Wrong network",
      text: "This wallet is not on Stellar Testnet. Switch the wallet to Testnet and try again.",
    };
  }
  const text = explainError(error);
  if (/invalid domain|127\.0\.0\.1/.test(text)) {
    return classifyError(new Error("invalid domain"));
  }
  return { kind: "other", title: "Something went wrong", text };
}
