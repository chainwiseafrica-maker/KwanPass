import { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { formatGhs } from "@kwanpass/clients";
import { loadFareTable, publishedFares, type FareTable } from "../fare-table";
import { useDialog } from "../feedback";
import { useClients } from "../useClients";

export type FareView =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; table: FareTable };

function money(stroops: bigint): string {
  return `GHS ${formatGhs(stroops)}`;
}

function transferTotals(table: FareTable): { apart: bigint; together: bigint } {
  return { apart: table.bus + table.train, together: table.bus + table.trainAfterBus };
}

/** Compact price board for the overlay. */
export function FareGrid({ table }: { table: FareTable }) {
  const trip = transferTotals(table);
  const rows = [
    ["Bus", money(table.bus), "Flat"],
    ["Train", money(table.train), "Alone"],
    ["After a bus", money(table.trainAfterBus), "Within an hour"],
    ["Daily cap", money(table.cap), "Bus and train"],
    ["Taxi", money(table.taxiBase), `${formatGhs(table.perKm)}/km · ${formatGhs(table.perMin)}/min`],
  ] as const;
  return (
    <div className="fare-board fare-board-compact" data-testid="fare-board" data-source={table.source}>
      {rows.map(([label, figure, note]) => (
        <article key={label} data-testid={label === "Daily cap" ? "daily-cap" : undefined}>
          <span>{label}</span>
          <strong>{figure}</strong>
          <em>{note}</em>
        </article>
      ))}
      <p
        className="fare-transfer"
        data-testid="transfer-example"
        data-apart={formatGhs(trip.apart)}
        data-together={formatGhs(trip.together)}
      >
        Bus then train: {money(trip.together)}
        <span> (was {money(trip.apart)})</span>
      </p>
    </div>
  );
}

export function useFareView(enabled: boolean): FareView {
  const { clients, error: configError } = useClients();
  const [view, setView] = useState<FareView>({ status: "loading" });
  useEffect(() => {
    if (!enabled) return;
    if (configError) {
      setView({ status: "error", message: configError });
      return;
    }
    if (!clients) return;
    let stop = false;
    setView({ status: "loading" });
    loadFareTable(clients)
      .then((table) => { if (!stop) setView({ status: "ready", table }); })
      .catch(() => { if (!stop) setView({ status: "error", message: "The fares for today did not load." }); });
    return () => { stop = true; };
  }, [enabled, clients, configError]);
  return view;
}

export function FaresOverlay({
  open,
  onClose,
  view,
}: {
  open: boolean;
  onClose: () => void;
  view?: FareView;
}) {
  const live = useFareView(open && view === undefined);
  const shown = view ?? live;
  const table = shown.status === "ready" ? shown.table : publishedFares();
  const ref = useDialog(open, onClose);
  const status = shown.status === "loading"
    ? "Checking today’s fares…"
    : shown.status === "error"
      ? "Showing published fares."
      : "Today’s fares";

  if (!open) return null;

  return (
    <>
      <button type="button" className="sheet-scrim how-scrim" aria-label="Dismiss" onClick={onClose} />
      <div
        className="how-overlay fares-overlay"
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby="fares-title"
        data-testid="fares-overlay"
      >
        <div className="how-overlay-head">
          <div>
            <p className="eyebrow">Fares</p>
            <h2 id="fares-title">What a ride costs</h2>
          </div>
          <button type="button" className="icon-button" data-sheet-focus aria-label="Close" onClick={onClose}>
            ×
          </button>
        </div>
        <p className="hint" role="status" aria-live="polite" data-testid="fares-status">{status}</p>
        <FareGrid table={table} />
        <button className="button xl wide" type="button" onClick={onClose}>
          Done
        </button>
      </div>
    </>
  );
}

/** Old /fares URL opens the home overlay. */
export function FaresPage() {
  return <Navigate to="/?fares=1" replace />;
}
