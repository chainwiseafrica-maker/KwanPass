import { driverProfileComplete, type DriverProfile } from "./profile";

/** Who this phone was set up as. Returning people land on that home. */
export type AccountRole = "rider" | "driver";

/**
 * First-run progress, kept on this device so a reload resumes where the person stopped.
 * Driver phone, payout number, plate, and permit stay here. There is no endpoint for them yet.
 */
export interface Onboarding {
  role?: AccountRole;
  /** Name typed during setup. It labels the card face. It is not stored on-chain. */
  holder?: string;
  /** Rider phone, local `0XXXXXXXXX`. Collected before the first top-up check. */
  phone?: string;
  wallet?: string;
  walletTx?: string;
  card?: string;
  cardTx?: string;
  /** The card face has been shown. Add money comes after that. */
  cardSeen?: boolean;
  /** Payment hash for the first top-up. */
  topupTx?: string;
  topupGhs?: string;
  skippedTopUp?: boolean;
  driver?: DriverProfile;
  /** The identity step was submitted. Verification itself lives in `kyc.ts`. */
  identitySubmitted?: boolean;
  /** This phone was registered and a card was read on it. */
  meterReady?: boolean;
}

export type Step = "role" | "passkey" | "card" | "topup" | "details" | "identity" | "meter" | "done";

export const RIDER_PROGRESS = ["Passkey", "Card", "Add money"] as const;
export const DRIVER_PROGRESS = ["Passkey", "Details", "Identity", "This phone"] as const;

export const ONBOARDING_KEY = "kwanpass.onboarding.v1";

/** Per-wallet progress so a second passkey does not inherit another driver's name. */
export function onboardingKeyFor(wallet?: string | null): string {
  return wallet ? `${ONBOARDING_KEY}:${wallet}` : ONBOARDING_KEY;
}

export function stepFor(state: Onboarding): Step {
  if (state.role !== "rider" && state.role !== "driver") return "role";
  if (state.role === "driver") return driverStep(state);
  return riderStep(state);
}

function riderStep(state: Onboarding): Step {
  if (!state.wallet) return "passkey";
  if (!state.card || !state.cardSeen) return "card";
  if (!state.topupTx && !state.skippedTopUp) return "topup";
  return "done";
}

function driverStep(state: Onboarding): Step {
  if (!state.wallet) return "passkey";
  if (!driverProfileComplete(state.driver)) return "details";
  if (!state.identitySubmitted) return "identity";
  if (!state.meterReady) return "meter";
  return "done";
}

/** Role picker, the direct driver link, or the "use my rider card" side path. */
export function shownStep(state: Onboarding, options?: { change?: boolean; intent?: string | null }): Step {
  if (options?.change) return "role";
  if (options?.intent === "rider-card") {
    if (!state.wallet) return "passkey";
    if (!state.card || !state.cardSeen) return "card";
    return "done";
  }
  return stepFor(state);
}

export function riderDone(state: Onboarding): boolean {
  return state.role === "rider" && Boolean(state.wallet && state.card && state.cardSeen && (state.topupTx || state.skippedTopUp));
}

export function driverDone(state: Onboarding): boolean {
  return state.role === "driver"
    && Boolean(state.wallet)
    && driverProfileComplete(state.driver)
    && state.identitySubmitted === true
    && state.meterReady === true;
}

export function homeFor(state: Onboarding): "/start" | "/card" | "/driver" {
  if (driverDone(state)) return "/driver";
  if (riderDone(state)) return "/card";
  return "/start";
}

function readStored(key: string): Onboarding {
  try {
    const raw = localStorage.getItem(key);
    const value = raw ? (JSON.parse(raw) as Onboarding) : {};
    return value && typeof value === "object" ? value : {};
  } catch {
    return {};
  }
}

/**
 * Load setup for a wallet when known. A missing wallet key returns only that wallet id
 * so another account never inherits the previous driver's details.
 */
export function loadOnboarding(wallet?: string | null): Onboarding {
  if (wallet) {
    const keyed = readStored(onboardingKeyFor(wallet));
    if (keyed.wallet === wallet || Object.keys(keyed).length > 0) {
      return keyed.wallet ? keyed : { ...keyed, wallet };
    }
    const active = readStored(ONBOARDING_KEY);
    if (active.wallet === wallet) return active;
    return { wallet };
  }
  return readStored(ONBOARDING_KEY);
}

/** The driver check page records that this phone finished the identity step. */
export function markIdentitySubmitted(): Onboarding {
  const next = { ...loadOnboarding(), identitySubmitted: true };
  saveOnboarding(next);
  return next;
}

export function saveOnboarding(state: Onboarding): void {
  try {
    localStorage.setItem(ONBOARDING_KEY, JSON.stringify(state));
    if (state.wallet) localStorage.setItem(onboardingKeyFor(state.wallet), JSON.stringify(state));
  } catch {
    // Private mode: progress lasts for this visit only.
  }
}

export function onboarded(): boolean {
  const state = loadOnboarding();
  return riderDone(state) || driverDone(state);
}

/** Shortened Stellar address for display: first 4 and last 4 characters. */
export function shortAddress(address: string): string {
  return address.length > 12 ? `${address.slice(0, 4)}…${address.slice(-4)}` : address;
}
