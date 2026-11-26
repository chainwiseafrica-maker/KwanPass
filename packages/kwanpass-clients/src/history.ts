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
    if (entry.kind !== "bus" && entry.kind !== "train" && entry.kind !== "taxi") continue;
    if (Math.floor(Date.parse(entry.at) / 86_400_000) !== day) continue;
    spent += entry.amount;
  }
  return spent;
}

export async function loadHistory(clients: KwanpassClients, card?: bigint): Promise<HistoryEntry[]> {
  const latest = await clients.server.getLatestLedger();
  const contractIds = [
    clients.config.contracts.fareEngine,
    clients.config.contracts.taxiTariff,
    clients.config.contracts.settlement,
  ];
  const filters = [{ type: "contract" as const, contractIds }];
  // A start ledger too far behind the tip makes getEvents return no rows.
  const startLedger = Math.max(1, latest.sequence - 6_000);
  const entries: HistoryEntry[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 6; page += 1) {
    const response = await clients.server.getEvents(
      cursor
        ? { cursor, filters, limit: 100 }
        : { startLedger, filters, limit: 100 },
    );
    for (const event of response.events) {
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
    if (response.events.length < 100) break;
    cursor = response.cursor;
  }
  entries.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  return entries;
}

export function withdrawnTotal(entries: HistoryEntry[], recipient: string): bigint {
  return entries
    .filter((entry) => entry.kind === "withdraw" && entry.recipient === recipient)
    .reduce((sum, entry) => sum + entry.amount, 0n);
}
