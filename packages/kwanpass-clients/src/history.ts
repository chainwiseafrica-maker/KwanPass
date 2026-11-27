import type { KwanpassClients } from "./clients.js";
import { MODE_BUS, MODE_TRAIN } from "./fare.js";

export type HistoryKind = "topup" | "bus" | "train" | "taxi" | "withdraw";

export interface HistoryEntry {
  kind: HistoryKind;
  card?: bigint;
  amount: bigint;
  txHash: string;
  at: string;
  discounted: boolean;
  km?: number;
  metres?: number;
  waitSecs?: number;
  recipient?: string;
}

function asBigint(value: bigint | string | number | undefined): bigint {
  if (typeof value === "bigint") return value;
  if (value === undefined) return 0n;
  return BigInt(value);
}

function contractAddress(contractId: { contractId?: () => string } | string | undefined): string {
  if (!contractId) return "";
  if (typeof contractId === "string") return contractId;
  if (typeof contractId.contractId === "function") return contractId.contractId();
  return "";
}

export function spentToday(entries: HistoryEntry[], nowMs = Date.now()): bigint {
  const day = Math.floor(nowMs / 86_400_000);
  let spent = 0n;
  for (const entry of entries) {
    if (entry.kind !== "bus" && entry.kind !== "train") continue;
    if (Math.floor(Date.parse(entry.at) / 86_400_000) !== day) continue;
    spent += entry.amount;
  }
  return spent;
}

/** UTC midnight for the day that contains `nowMs`. */
export function utcMidnightMs(nowMs: number): number {
  return nowMs - (nowMs % 86_400_000);
}

type LedgerEvent = Awaited<ReturnType<KwanpassClients["server"]["getEvents"]>>["events"][number];

/**
 * Page backward in short ledger windows. A single start far behind the tip
 * comes back empty, so each window stays within a few thousand ledgers.
 */
async function collectSince(clients: KwanpassClients, contractIds: string[], sinceMs: number): Promise<LedgerEvent[]> {
  const latest = await clients.server.getLatestLedger();
  const filters = [{ type: "contract" as const, contractIds }];
  const window = 4_000;
  let end = latest.sequence;
  const rows: LedgerEvent[] = [];
  const seen = new Set<string>();
  for (let hop = 0; hop < 12 && end > 1; hop += 1) {
    const start = Math.max(1, end - window);
    let cursor: string | undefined;
    let oldest = Number.POSITIVE_INFINITY;
    for (let page = 0; page < 8; page += 1) {
      const response = await clients.server.getEvents(
        cursor
          ? { cursor, filters, limit: 100 }
          : { startLedger: start, endLedger: end, filters, limit: 100 },
      );
      for (const event of response.events) {
        const at = Date.parse(event.ledgerClosedAt);
        if (Number.isFinite(at)) oldest = Math.min(oldest, at);
        const key = `${event.txHash}:${event.ledgerClosedAt}:${String(event.contractId)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        if (!Number.isFinite(at) || at >= sinceMs) rows.push(event);
      }
      if (response.events.length < 100) break;
      cursor = response.cursor;
    }
    if (oldest < sinceMs || start === 1) break;
    end = start - 1;
  }
  return rows;
}

export async function loadHistory(clients: KwanpassClients, card?: bigint, nowMs = Date.now()): Promise<HistoryEntry[]> {
  const contractIds = [
    clients.config.contracts.fareEngine,
    clients.config.contracts.taxiTariff,
    clients.config.contracts.settlement,
  ];
  const events = await collectSince(clients, contractIds, utcMidnightMs(nowMs));
  const entries: HistoryEntry[] = [];
  for (const event of events) {
      const id = contractAddress(event.contractId);
      const at = event.ledgerClosedAt;
      if (id === clients.config.contracts.fareEngine) {
        const parsed = clients.fare.parseEvent(event.topic, event.value);
        if (!parsed) continue;
        if (parsed.name === "TopUp") {
          const eventCard = asBigint(parsed.data.card);
          if (card !== undefined && eventCard !== card) continue;
          entries.push({
            kind: "topup",
            card: eventCard,
            amount: asBigint(parsed.data.amount),
            txHash: event.txHash,
            at,
            discounted: false,
          });
        } else if (parsed.name === "Tap") {
          const eventCard = asBigint(parsed.data.card);
          if (card !== undefined && eventCard !== card) continue;
          const mode = Number(parsed.data.mode);
          const kind = mode === MODE_TRAIN ? "train" : mode === MODE_BUS ? "bus" : null;
          if (!kind) continue;
          entries.push({
            kind,
            card: eventCard,
            amount: asBigint(parsed.data.charged),
            txHash: event.txHash,
            at,
            discounted: parsed.data.discounted ?? false,
            km: parsed.data.km,
          });
        }
      } else if (id === clients.config.contracts.taxiTariff) {
        const parsed = clients.taxi.parseEvent(event.topic, event.value);
        if (!parsed || parsed.name !== "PayTrip") continue;
        const eventCard = asBigint(parsed.data.card);
        if (card !== undefined && eventCard !== card) continue;
        entries.push({
          kind: "taxi",
          card: eventCard,
          amount: asBigint(parsed.data.amount),
          txHash: event.txHash,
          at,
          discounted: false,
          metres: parsed.data.metres,
          waitSecs: parsed.data.wait_secs,
        });
      } else if (id === clients.config.contracts.settlement) {
        const parsed = clients.settlement.parseEvent(event.topic, event.value);
        if (!parsed || parsed.name !== "Withdraw") continue;
        entries.push({
          kind: "withdraw",
          amount: asBigint(parsed.data.amount),
          txHash: event.txHash,
          at,
          discounted: false,
          recipient: parsed.data.recipient,
        });
      }
    }
  entries.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  return entries;
}

export function withdrawnTotal(entries: HistoryEntry[], recipient: string): bigint {
  return entries
    .filter((entry) => entry.kind === "withdraw" && entry.recipient === recipient)
    .reduce((sum, entry) => sum + entry.amount, 0n);
}

export type ActivityName = "topup" | "tap" | "taxi" | "settle" | "withdraw";

export interface LedgerActivity {
  name: ActivityName;
  txHash: string;
  at: string;
  card?: bigint;
  mode?: number;
  amount: bigint;
  discounted: boolean;
  km?: number;
  metres?: number;
  waitSecs?: number;
  recipient?: string;
  operator?: string;
  instant?: boolean;
  operatorAmount?: bigint;
  driverAmount?: bigint;
  unionAmount?: bigint;
  platformAmount?: bigint;
}

export interface TodaySummary {
  busTaps: number;
  trainTaps: number;
  taxiTrips: number;
  revenue: bigint;
  discountCount: number;
  discountValue: bigint;
  operator: bigint;
  driver: bigint;
  union: bigint;
  platform: bigint;
}

function onDay(at: string, dayIndex: number): boolean {
  const parsed = Date.parse(at);
  if (Number.isNaN(parsed)) return false;
  return Math.floor(parsed / 86_400_000) === dayIndex;
}

/** Sum today's taps, taxi trips, discounts, and settlement credits. */
export function summarizeToday(events: LedgerActivity[], dayIndex: number, trainFare: bigint): TodaySummary {
  const summary: TodaySummary = {
    busTaps: 0,
    trainTaps: 0,
    taxiTrips: 0,
    revenue: 0n,
    discountCount: 0,
    discountValue: 0n,
    operator: 0n,
    driver: 0n,
    union: 0n,
    platform: 0n,
  };
  for (const event of events) {
    if (!onDay(event.at, dayIndex)) continue;
    if (event.name === "tap" && event.mode === MODE_BUS) {
      summary.busTaps += 1;
      summary.revenue += event.amount;
    } else if (event.name === "tap" && event.mode === MODE_TRAIN) {
      summary.trainTaps += 1;
      summary.revenue += event.amount;
      if (event.discounted && event.amount < trainFare) {
        summary.discountCount += 1;
        summary.discountValue += trainFare - event.amount;
      }
    } else if (event.name === "taxi") {
      summary.taxiTrips += 1;
      summary.revenue += event.amount;
    } else if (event.name === "settle") {
      summary.operator += event.operatorAmount ?? 0n;
      summary.driver += event.driverAmount ?? 0n;
      summary.union += event.unionAmount ?? 0n;
      summary.platform += event.platformAmount ?? 0n;
    }
  }
  return summary;
}

export async function loadActivity(clients: KwanpassClients, nowMs = Date.now()): Promise<LedgerActivity[]> {
  const contractIds = [
    clients.config.contracts.fareEngine,
    clients.config.contracts.taxiTariff,
    clients.config.contracts.settlement,
  ];
  const events = await collectSince(clients, contractIds, utcMidnightMs(nowMs));
  const entries: LedgerActivity[] = [];
  for (const event of events) {
      const id = contractAddress(event.contractId);
      const at = event.ledgerClosedAt;
      if (id === clients.config.contracts.fareEngine) {
        const parsed = clients.fare.parseEvent(event.topic, event.value);
        if (!parsed) continue;
        if (parsed.name === "TopUp") {
          entries.push({
            name: "topup",
            card: asBigint(parsed.data.card),
            amount: asBigint(parsed.data.amount),
            txHash: event.txHash,
            at,
            discounted: false,
          });
        } else if (parsed.name === "Tap") {
          entries.push({
            name: "tap",
            card: asBigint(parsed.data.card),
            mode: Number(parsed.data.mode),
            amount: asBigint(parsed.data.charged),
            txHash: event.txHash,
            at,
            discounted: parsed.data.discounted ?? false,
            km: parsed.data.km,
          });
        }
      } else if (id === clients.config.contracts.taxiTariff) {
        const parsed = clients.taxi.parseEvent(event.topic, event.value);
        if (!parsed || parsed.name !== "PayTrip") continue;
        entries.push({
          name: "taxi",
          card: asBigint(parsed.data.card),
          amount: asBigint(parsed.data.amount),
          txHash: event.txHash,
          at,
          discounted: false,
          metres: parsed.data.metres,
          waitSecs: parsed.data.wait_secs,
        });
      } else if (id === clients.config.contracts.settlement) {
        const parsed = clients.settlement.parseEvent(event.topic, event.value);
        if (!parsed) continue;
        if (parsed.name === "Withdraw") {
          entries.push({
            name: "withdraw",
            amount: asBigint(parsed.data.amount),
            txHash: event.txHash,
            at,
            discounted: false,
            recipient: parsed.data.recipient,
          });
        } else if (parsed.name === "Settle") {
          entries.push({
            name: "settle",
            amount: asBigint(parsed.data.amount),
            txHash: event.txHash,
            at,
            discounted: false,
            operator: parsed.data.operator,
            instant: parsed.data.instant,
            operatorAmount: asBigint(parsed.data.operator_amount),
            driverAmount: asBigint(parsed.data.driver_amount),
            unionAmount: asBigint(parsed.data.union_amount),
            platformAmount: asBigint(parsed.data.platform_amount),
          });
        }
      }
    }
  entries.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  return entries;
}
