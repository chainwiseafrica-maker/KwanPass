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
  const table = shown.status === "ready" ? shown.table : publishedFares();
  const status = shown.status === "loading"
    ? "Reading the fare contracts."
    : shown.status === "error"
      ? `${shown.message} These are the published fares.`
      : "Read from the fare and taxi contracts.";
  return (
    <main id="content" className="band phone-column">
      <div className="band-head">
        <p className="eyebrow">Fares</p>
        <h1>What a ride costs</h1>
        <p>Bus, train, the daily cap, and the taxi meter. Figures come from the fare contracts.</p>
      </div>
      <p className="hint" role="status" aria-live="polite" data-testid="fares-status">{status}</p>
      {shown.status === "error" ? <Banner kind="bad">{shown.message} These are the published fares.</Banner> : null}
      <FareGrid table={table} />
    </main>
  );
}
