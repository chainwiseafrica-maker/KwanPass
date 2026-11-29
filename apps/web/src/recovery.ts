import { explainError } from "@kwanpass/clients";

/** Stellar strkey: account `G…` or contract `C…`. Muxed `M…` is not accepted. */
const STELLAR_ADDRESS = /^[GC][A-Z2-7]{55}$/;

const PASSKEY_CANCEL = /not ?allowed|cancel|abort|no (passkey|credential)|not found|user denied/i;

export function isRecoveryAddress(raw: string): boolean {
  return STELLAR_ADDRESS.test(raw.trim());
}

export function parseRecoveryAddress(raw: string): string {
  const text = raw.trim();
  if (!isRecoveryAddress(text)) {
    throw new Error("Enter a Stellar account (G…) or contract (C…) address.");
  }
  return text;
}

export function isPasskeyCancel(error: unknown): boolean {
  const raw = error instanceof Error ? error.message : String(error);
  return PASSKEY_CANCEL.test(raw);
}

export function explainRecoveryError(error: unknown): string {
  if (isPasskeyCancel(error)) return "Passkey confirmation was cancelled. The recovery address was not saved.";
  const raw = error instanceof Error ? error.message : String(error);
  if (/CardBlocked|Error\(Contract, #3\)/.test(raw)) {
    return "This card is frozen. The recovery address cannot be changed until an operator unblocks it.";
  }
  if (/NotOwner|Error\(Contract, #12\)/.test(raw)) {
    return "Only the owner of this card can set the recovery address.";
  }
  return explainError(error, "fare");
}

export function explainRefundError(error: unknown): string {
  if (isPasskeyCancel(error)) return "Passkey confirmation was cancelled. Nothing was sent.";
  const raw = error instanceof Error ? error.message : String(error);
  if (/NotRegistered|Error\(Contract, #9\)/.test(raw)) {
    return "This card has no recovery address. The owner sets one in the wallet before the card is blocked.";
  }
  if (/InvalidAmount|Error\(Contract, #2\)/.test(raw)) {
    return "There is no balance left to refund.";
  }
  if (/Unauthorized|Error\(Contract, #1\)/.test(raw)) {
    return "This passkey does not have the ops role.";
  }
  return explainError(error, "fare");
}

export function explainWithdrawError(error: unknown): string {
  if (isPasskeyCancel(error)) return "Passkey confirmation was cancelled. Nothing was moved.";
  const raw = error instanceof Error ? error.message : String(error);
  if (/CardBlocked|Error\(Contract, #3\)/.test(raw)) {
    return "This card is frozen. Ops refunds the balance to the recovery address you saved.";
  }
  return explainError(error, "fare");
}
