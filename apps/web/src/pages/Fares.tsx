import { useEffect, useState } from "react";
import { formatGhs } from "@kwanpass/clients";
import { loadFareTable, publishedFares, type FareTable } from "../fare-table";
import { useClients } from "../useClients";
import { Banner } from "./Shell";

export type FareView =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; table: FareTable };

function money(stroops: bigint): string {
  return `GHS ${formatGhs(stroops)}`;
}

export function FareGrid({ table }: { table: FareTable }) {
  const rows = [
    ["Bus", money(table.bus), "Flat fare"],
    ["Train", money(table.train), "On its own"],
    ["Train after a bus", money(table.trainAfterBus), "Within the hour, same card"],
    ["Daily cap", money(table.cap), "Bus and train only"],
    ["Taxi", money(table.taxiBase), `then ${formatGhs(table.perKm)}/km + ${formatGhs(table.perMin)}/min`],
  ] as const;
  return (
    <div className="fare-board" data-testid="fare-board" data-source={table.source}>
      {rows.map(([label, figure, note]) => (
        <article key={label}>
          <span>{label}</span>
          <strong>{figure}</strong>
          <em>{note}</em>
        </article>
      ))}
    </div>
  );
}

function useFareView(enabled: boolean): FareView {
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
      .catch(() => { if (!stop) setView({ status: "error", message: "The fare contracts did not answer." }); });
    return () => { stop = true; };
  }, [enabled, clients, configError]);
  return view;
}

export function FaresPage({ view }: { view?: FareView }) {
  const live = useFareView(view === undefined);
  const shown = view ?? live;
  const table = shown.status === "ready" ? shown.table : shown.status === "error" ? publishedFares() : null;
  return (
    <main id="content" className="band">
      <div className="band-head">
        <p className="eyebrow">Fares</p>
        <h1>What a ride costs</h1>
        <p>Bus, train, the daily cap, and the taxi meter. Figures come from the fare contracts.</p>
      </div>
      {shown.status === "loading" ? (
        <div role="status" aria-live="polite" aria-label="Loading fares" aria-busy="true" data-testid="fares-loading">
          <div className="skeleton-line" />
          <div className="skeleton-line" />
        </div>
      ) : null}
      {shown.status === "error" ? <Banner kind="bad">{shown.message} These are the published fares.</Banner> : null}
      {table ? <FareGrid table={table} /> : null}
      {shown.status === "ready" ? <p className="hint">Read from the fare and taxi contracts.</p> : null}
    </main>
  );
}
