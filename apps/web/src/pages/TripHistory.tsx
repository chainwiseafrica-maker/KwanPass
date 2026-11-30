import { useMemo, useState } from "react";
import type { HistoryEntry, HistoryKind } from "@kwanpass/clients";
import { formatClock, formatMoney, groupByDay } from "../display";
import { Glyph } from "../ui";
import { TxLink } from "./Shell";

type Filter = "all" | "bus" | "train" | "taxi" | "topup";

const filters: ReadonlyArray<readonly [Filter, string]> = [
  ["all", "All"],
  ["bus", "Bus"],
  ["train", "Train"],
  ["taxi", "Taxi"],
  ["topup", "Top-ups"],
];

export function glyphFor(kind: HistoryKind): "bus" | "train" | "taxi" | "topup" | "withdraw" {
  if (kind === "bus" || kind === "train" || kind === "taxi" || kind === "topup") return kind;
  return "withdraw";
}

export function entryLabel(entry: HistoryEntry): string {
  if (entry.kind === "topup") return "Top up";
  if (entry.kind === "bus") return "Bus";
  if (entry.kind === "train") return "Train";
  if (entry.kind === "taxi") return "Taxi";
  return "Withdraw";
}

/** Trips for one card, grouped by UTC day (Ghana keeps UTC) with a filter chip row. */
export function TripHistory({
  trips,
  ready,
  loadingEarlier,
  onSelect,
  nowMs = Date.now(),
  emptyTitle = "No trips in the last 7 days",
  emptyHint = "Add money, then show the card code on the bus, the train, or in a taxi. Each fare opens as a receipt.",
}: {
  trips: HistoryEntry[];
  ready: boolean;
  loadingEarlier: boolean;
  onSelect: (entry: HistoryEntry) => void;
  nowMs?: number;
  emptyTitle?: string;
  emptyHint?: string;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const counts = useMemo(() => {
    const out: Record<Filter, number> = { all: trips.length, bus: 0, train: 0, taxi: 0, topup: 0 };
    for (const entry of trips) if (entry.kind in out) out[entry.kind as Filter] += 1;
    return out;
  }, [trips]);
  const shown = useMemo(() => (filter === "all" ? trips : trips.filter((entry) => entry.kind === filter)), [trips, filter]);
  const groups = useMemo(() => groupByDay(shown, nowMs), [shown, nowMs]);

  return (
    <section className="panel stack trips-panel" aria-labelledby="trips-title">
      <h2 id="trips-title">Trips</h2>
      {trips.length > 0 ? (
        <div className="chips" role="group" aria-label="Filter trips">
          {filters.map(([key, name]) => (
            <button key={key} type="button" className="chip-filter" aria-pressed={filter === key} onClick={() => setFilter(key)}>
              {name}
              <span className="chip-count">{counts[key]}</span>
            </button>
          ))}
        </div>
      ) : null}
      {!ready ? (
        <div role="status" aria-live="polite" aria-busy="true" aria-label="Loading trips">
          <div className="skeleton-line" />
          <div className="skeleton-line" />
        </div>
      ) : null}
      {ready && trips.length === 0 && !loadingEarlier ? (
        <div className="empty">
          <p className="empty-title">{emptyTitle}</p>
          <p className="hint">{emptyHint}</p>
        </div>
      ) : null}
      {ready && trips.length > 0 && shown.length === 0 ? (
        <div className="empty">
          <p className="empty-title">Nothing under {filters.find(([key]) => key === filter)?.[1]}</p>
          <p className="hint">Pick All to see every trip from the last 7 days.</p>
        </div>
      ) : null}
      <div data-testid="history">
        {groups.map((group) => (
          <section key={group.day} className="day-group" aria-label={group.heading}>
            <h3 className="day-heading">{group.heading}</h3>
            <ul className="history trips">
              {group.items.map((entry) => (
                <li key={`${entry.txHash}-${entry.kind}`}>
                  <Glyph kind={glyphFor(entry.kind)} />
                  <button className="tx-open" type="button" onClick={() => onSelect(entry)}>
                    <span className="tx-title">{entryLabel(entry)}</span>
                    <span className="tx-meta">
                      {formatClock(entry.at)}
                      {entry.discounted ? <span className="badge">Transfer discount</span> : null}
                    </span>
                  </button>
                  <strong>{entry.kind === "topup" ? "+" : "−"}{formatMoney(entry.amount)}</strong>
                  <TxLink hash={entry.txHash} />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      {ready && loadingEarlier ? <p className="hint" role="status">Loading earlier days…</p> : null}
    </section>
  );
}
