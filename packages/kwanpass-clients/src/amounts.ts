export const STROOPS_PER_GHS = 10_000_000n;

/** Format stroops as a GHS decimal. At least two places, up to seven when needed. */
export function formatGhs(stroops: bigint): string {
  const negative = stroops < 0n;
  const absolute = negative ? -stroops : stroops;
  const whole = absolute / STROOPS_PER_GHS;
  const fraction = (absolute % STROOPS_PER_GHS).toString().padStart(7, "0");
  const trimmed = fraction.replace(/0+$/, "");
  const shown = trimmed.length < 2 ? fraction.slice(0, 2) : trimmed;
  return `${negative ? "-" : ""}${whole.toString()}.${shown}`;
}

/** Parse a GHS decimal into stroops. Rejects more than 7 decimal places. */
export function parseGhs(input: string): bigint {
  const trimmed = input.trim();
  const match = /^(\d+)(?:\.(\d{1,7}))?$/.exec(trimmed);
  if (!match) {
    throw new Error("Enter an amount like 5.00");
  }
  const whole = BigInt(match[1]);
  const fraction = (match[2] ?? "").padEnd(7, "0");
  return whole * STROOPS_PER_GHS + BigInt(fraction);
}
