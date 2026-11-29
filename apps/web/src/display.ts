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

/** On-chain unit. Only the wallet page, top-up confirmations and transaction details show it; everywhere else says GHS. */
export function formatKghs(stroops: bigint): string {
  return `KGHS ${formatGhs(stroops)}`;
}

/** Shown wherever GHS and KGHS appear together. */
export const KGHS_NOTE = "1 KGHS = GHS 1";

/** Two-decimal amount for dashboards (rounded half up). Receipts and the ledger keep the exact figure. */
export function formatMoneyShort(stroops: bigint): string {
  return `GHS ${formatHero(stroops)}`;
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

/** Heading for a UTC day: Today, Yesterday, or "Wed 26 Nov". */
export function dayHeading(dayIndex: number, nowMs = Date.now()): string {
  const today = Math.floor(nowMs / 86_400_000);
  if (dayIndex === today) return "Today";
  if (dayIndex === today - 1) return "Yesterday";
  return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }).format(
    new Date(dayIndex * 86_400_000),
  );
}

export interface DayGroup<T> {
  day: number;
  heading: string;
  items: T[];
}

/** Group newest-first entries by UTC day, keeping their order. Entries without a valid time are left out. */
export function groupByDay<T extends { at: string }>(entries: T[], nowMs = Date.now()): Array<DayGroup<T>> {
  const groups: Array<DayGroup<T>> = [];
  for (const entry of entries) {
    const time = Date.parse(entry.at);
    if (Number.isNaN(time)) continue;
    const day = Math.floor(time / 86_400_000);
    const last = groups[groups.length - 1];
    if (last && last.day === day) last.items.push(entry);
    else groups.push({ day, heading: dayHeading(day, nowMs), items: [entry] });
  }
  return groups;
}

/** Local time of day for a row under a day heading. Ledger time in Ghana stays on UTC. */
export function formatClock(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(date);
}
