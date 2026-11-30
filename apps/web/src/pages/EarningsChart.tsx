import type { DayEarnings } from "@kwanpass/clients";
import { dayHeading, formatMoney } from "../display";

const STROOPS_PER_CEDI = 10_000_000n;

function weekday(date: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short" }).format(new Date(date));
}

/**
 * Seven UTC days of the driver's share of instant payouts, read from on-chain Settle events.
 * Bars are scaled to the busiest day. Zero days stay on the axis so a quiet week looks quiet.
 */
export interface ChartCopy {
  noun: [one: string, many: string];
  empty: string;
  note: string;
  label: string;
}

const driverCopy: ChartCopy = {
  noun: ["paid trip", "paid trips"],
  empty: "No taxi trips paid out in the last 7 days.",
  note: "The driver's share of each fare, as the settlement contract split it. Whole cedis shown on the bars.",
  label: "Earnings by day, last 7 days",
};

export function EarningsChart({ rows, nowMs = Date.now(), copy = driverCopy }: { rows: DayEarnings[] | null; nowMs?: number; copy?: ChartCopy }) {
  if (rows === null) {
    return (
      <figure className="earnings" aria-busy="true" aria-label="Loading earnings">
        <figcaption>
          <strong className="skeleton"> </strong>
          <span className="hint">Reading the last 7 days.</span>
        </figcaption>
        <ol className="bars" aria-hidden="true">
          {Array.from({ length: 7 }, (_, index) => (
            <li key={index} className="bar"><span className="bar-track" /></li>
          ))}
        </ol>
      </figure>
    );
  }
  const total = rows.reduce((sum, row) => sum + row.earned, 0n);
  const trips = rows.reduce((sum, row) => sum + row.trips, 0);
  const max = rows.reduce((peak, row) => (row.earned > peak ? row.earned : peak), 0n);
  const best = rows.find((row) => row.earned === max && max > 0n);
  return (
    <figure className="earnings" data-testid="earnings">
      <figcaption>
        <strong data-testid="earnings-total">{formatMoney(total)}</strong>
        <span className="hint">
          {trips === 0 ? copy.empty : `${trips} ${trips === 1 ? copy.noun[0] : copy.noun[1]} in the last 7 days`}
        </span>
      </figcaption>
      <ol className="bars" aria-label={copy.label}>
        {rows.map((row) => {
          const share = max === 0n ? 0 : Number((row.earned * 1000n) / max) / 10;
          const today = dayHeading(row.day, nowMs) === "Today";
          return (
            <li key={row.day} className={`bar${today ? " is-today" : ""}${row === best ? " is-best" : ""}`}>
              <span className="bar-value" aria-hidden="true">
                {row.earned === 0n ? "" : (row.earned / STROOPS_PER_CEDI).toString()}
              </span>
              <span className="bar-track" aria-hidden="true">
                <span className="bar-fill" style={{ height: `${row.earned === 0n ? 0 : Math.max(share, 4)}%` }} />
              </span>
              <span className="bar-day" aria-hidden="true">{today ? "Today" : weekday(row.date)}</span>
              <span className="visually-hidden">
                {`${dayHeading(row.day, nowMs)}: ${formatMoney(row.earned)}, ${row.trips} ${row.trips === 1 ? "trip" : "trips"}`}
              </span>
            </li>
          );
        })}
      </ol>
      <p className="hint">{copy.note}</p>
    </figure>
  );
}
