/** First-run progress, kept on this device so a reload resumes where the rider stopped. */
export interface Onboarding {
  /** Name the rider typed. It labels the card face. It is not stored on-chain. */
  holder?: string;
  wallet?: string;
  walletTx?: string;
  card?: string;
  cardTx?: string;
  /** Anchor KGHS payment hash for the first top-up. */
  topupTx?: string;
  topupGhs?: string;
  skippedTopUp?: boolean;
}

export type Step = "wallet" | "card" | "topup" | "done";
export const STEPS: ReadonlyArray<readonly [Exclude<Step, "done">, string]> = [
  ["wallet", "Passkey wallet"],
  ["card", "Card"],
  ["topup", "First top-up"],
];

export const ONBOARDING_KEY = "kwanpass.onboarding.v1";

export function stepFor(state: Onboarding): Step {
  if (!state.wallet) return "wallet";
  if (!state.card) return "card";
  if (!state.topupTx && !state.skippedTopUp) return "topup";
  return "done";
}

export function loadOnboarding(): Onboarding {
  try {
    const raw = localStorage.getItem(ONBOARDING_KEY);
    const value = raw ? (JSON.parse(raw) as Onboarding) : {};
    return value && typeof value === "object" ? value : {};
  } catch {
    return {};
  }
}

export function saveOnboarding(state: Onboarding): void {
  try {
    localStorage.setItem(ONBOARDING_KEY, JSON.stringify(state));
  } catch {
    // Private mode: progress lasts for this visit only.
  }
}

export function onboarded(): boolean {
  return stepFor(loadOnboarding()) === "done";
}

/** Shortened Stellar address for display: first 4 and last 4 characters. */
export function shortAddress(address: string): string {
  return address.length > 12 ? `${address.slice(0, 4)}…${address.slice(-4)}` : address;
}
