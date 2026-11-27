import { formatGhs } from "@kwanpass/clients";

const HUNDREDTH = 100_000n;

/** Two-decimal amount for the large balance. Receipts keep the exact stroop figure. */
export function formatHero(stroops: bigint): string {
  const negative = stroops < 0n;
  const absolute = negative ? -stroops : stroops;
  const hundredths = (absolute + HUNDREDTH / 2n) / HUNDREDTH;
  const whole = hundredths / 100n;
  const frac = (hundredths % 100n).toString().padStart(2, "0");
  return `${negative ? "-" : ""}${whole.toString()}.${frac}`;
}

/** Consumer amount. The ledger asset is counted in Ghana cedis. */
export function formatMoney(stroops: bigint): string {
  return `GHS ${formatGhs(stroops)}`;
}

/** Ledger time in Ghana, which stays on UTC. */
export function formatWhen(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
}
