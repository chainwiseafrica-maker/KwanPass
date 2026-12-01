import { DEMO_CARD_KEY, OUTBOX_RESET_EVENT } from "./demo-card";
import { ONBOARDING_KEY } from "./onboarding";

const WALLET_CARD_KEY = "kwanpass.wallet.card";
const PENDING_TOPUP_PREFIX = "kwanpass.topup.v1:";

/**
 * Wipe rider card + onboarding leftovers on this phone after sign-out (KP-007).
 * Does not touch validator outbox/device keys — those are a staff phone job.
 */
export function clearLocalRiderSession(): void {
  try {
    localStorage.removeItem(DEMO_CARD_KEY);
    localStorage.removeItem(WALLET_CARD_KEY);
    localStorage.removeItem(ONBOARDING_KEY);
    localStorage.removeItem("kwanpass.signin.rider");
    const doomed: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key && (key.startsWith(PENDING_TOPUP_PREFIX) || key.startsWith(`${ONBOARDING_KEY}:`))) doomed.push(key);
    }
    for (const key of doomed) localStorage.removeItem(key);
  } catch {
    // Private mode: in-memory state still clears via the caller.
  }
  try {
    window.dispatchEvent(new CustomEvent("kwanpass-demo-card", { detail: "" }));
    window.dispatchEvent(new Event(OUTBOX_RESET_EVENT));
  } catch {
    // Non-browser test hosts.
  }
}
