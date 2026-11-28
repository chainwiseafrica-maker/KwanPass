/** The cap is a limit being met, not a fault: the validator shows it as its own state. */
export const CAP_PREFIX = "This card has used today's bus and train cap.";

export function isCapMessage(message: string | undefined): boolean {
  return Boolean(message?.startsWith(CAP_PREFIX));
}

export const CAP_RESET_NOTE =
  "The bus and train cap resets at 00:00 UTC. A taxi is charged in full and does not use this cap.";

/** The contract text is for logs. The rider sees when the cap returns. */
export function presentCapError(message: string): string {
  if (message === "Daily cap reached") {
    return `${CAP_PREFIX} ${CAP_RESET_NOTE} Choose another card, or wait for the reset.`;
  }
  return message;
}
