export const DEMO_CARD_KEY = "kwanpass-demo-card";
export const DEMO_CARD_EVENT = "kwanpass-demo-card";
export const OUTBOX_RESET_EVENT = "kwanpass-outbox-reset";

export function readDemoCard(): string {
  try {
    return localStorage.getItem(DEMO_CARD_KEY) || "1001";
  } catch {
    return "1001";
  }
}

export function writeDemoCard(card: string): void {
  try {
    localStorage.setItem(DEMO_CARD_KEY, card);
  } catch {
    // The drawer still updates the open page through the event.
  }
  window.dispatchEvent(new CustomEvent(DEMO_CARD_EVENT, { detail: card }));
}
