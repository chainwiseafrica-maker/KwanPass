export const CAP_RESET_NOTE =
  "The bus and train cap resets at 00:00 UTC. A taxi is charged in full and does not use this cap.";

/** The contract text is for logs. The rider sees when the cap returns. */
export function presentCapError(message: string): string {
  if (message === "Daily cap reached") {
    return `This card has used today's bus and train cap. ${CAP_RESET_NOTE} Choose another card, or wait for the reset.`;
  }
  return message;
}
