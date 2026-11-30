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

function transferTotals(table: FareTable): { apart: bigint; together: bigint } {
  return { apart: table.bus + table.train, together: table.bus + table.trainAfterBus };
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
      .catch(() => { if (!stop) setView({ status: "error", message: "The fares for today did not load." }); });
    return () => { stop = true; };
  }, [enabled, clients, configError]);
  return view;
}

export function FaresPage({ view }: { view?: FareView }) {
  const live = useFareView(view === undefined);
  const shown = view ?? live;
  const table = shown.status === "ready" ? shown.table : publishedFares();
  const trip = transferTotals(table);
  const status = shown.status === "loading"
    ? "Checking the fares for today."
    : shown.status === "error"
      ? `${shown.message} These are the published fares.`
      : "These are the fares for today.";
  return (
    <main id="content" className="band phone-column">
      <div className="band-head">
        <p className="eyebrow">Fares</p>
        <h1>What a ride costs</h1>
        <p>Bus, train, and taxi. Bus and train share one daily cap.</p>
      </div>
      <p className="hint" role="status" aria-live="polite" data-testid="fares-status">{status}</p>
      {shown.status === "error" ? <Banner kind="bad">{shown.message} These are the published fares.</Banner> : null}
      <aside className="cap-callout" data-testid="daily-cap">
        <p className="eyebrow">Daily cap</p>
        <strong>{money(table.cap)}</strong>
        <p>Bus and train stop here for the day. A taxi is charged in full and does not use this cap.</p>
      </aside>
      <section
        className="transfer-example"
        data-testid="transfer-example"
        data-apart={formatGhs(trip.apart)}
        data-together={formatGhs(trip.together)}
      >
        <h2>Bus, then a train within the hour</h2>
        <p>On their own that is {money(trip.apart)}. With the transfer discount it is {money(trip.together)}.</p>
      </section>
      <FareGrid table={table} />
    </main>
  );
}
