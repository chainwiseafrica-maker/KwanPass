const HUNDREDTH = 100_000n;

/** Two-decimal KGHS for the large balance. Receipts keep the exact stroop figure. */
export function formatHero(stroops: bigint): string {
  const negative = stroops < 0n;
  const absolute = negative ? -stroops : stroops;
  const hundredths = (absolute + HUNDREDTH / 2n) / HUNDREDTH;
  const whole = hundredths / 100n;
  const frac = (hundredths % 100n).toString().padStart(2, "0");
  return `${negative ? "-" : ""}${whole.toString()}.${frac}`;
}
