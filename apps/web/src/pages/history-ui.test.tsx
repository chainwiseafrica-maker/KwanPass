import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import type { DayEarnings, HistoryEntry } from "@kwanpass/clients";
import { EarningsChart } from "./EarningsChart";
import { TripHistory } from "./TripHistory";

const now = Date.parse("2026-11-28T10:00:00Z");
const dayOf = (ms: number) => Math.floor(ms / 86_400_000);

describe("EarningsChart", () => {
  const rows: DayEarnings[] = [
    { day: dayOf(now) - 1, date: "2026-11-27T00:00:00.000Z", earned: 631_800_000n, trips: 3 },
    { day: dayOf(now), date: "2026-11-28T00:00:00.000Z", earned: 0n, trips: 0 },
  ];
  it("totals the week and labels each day for screen readers", () => {
    const html = renderToStaticMarkup(<EarningsChart rows={rows} nowMs={now} />);
    expect(html).toContain("GHS 63.18");
    expect(html).toContain("3 paid trips in the last 7 days");
    expect(html).toContain("Yesterday: GHS 63.18, 3 trips");
    expect(html).toContain("Today: GHS 0.00, 0 trips");
  });
  it("shows a skeleton while reading", () => {
    expect(renderToStaticMarkup(<EarningsChart rows={null} />)).toContain('aria-busy="true"');
  });
});

describe("TripHistory", () => {
  const trips: HistoryEntry[] = [
    { kind: "bus", amount: 50_000_000n, txHash: "a".repeat(64), at: "2026-11-28T09:00:00Z", discounted: false },
    { kind: "taxi", amount: 100_000_000n, txHash: "b".repeat(64), at: "2026-11-27T09:00:00Z", discounted: false },
  ];
  it("groups by day under headings and offers filter chips with counts", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <TripHistory trips={trips} ready loadingEarlier={false} onSelect={() => undefined} nowMs={now} />
      </MemoryRouter>,
    );
    expect(html).toContain("Today");
    expect(html).toContain("Yesterday");
    expect(html).toContain('aria-label="Filter trips"');
    expect(html).toContain("Top-ups");
    expect(html).toContain("09:00");
  });
  it("says so when a week is empty", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <TripHistory trips={[]} ready loadingEarlier={false} onSelect={() => undefined} nowMs={now} />
      </MemoryRouter>,
    );
    expect(html).toContain("No trips in the last 7 days");
  });
  it("names the loading skeleton for assistive tech", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <TripHistory trips={[]} ready={false} loadingEarlier={false} onSelect={() => undefined} nowMs={now} />
      </MemoryRouter>,
    );
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-label="Loading trips"');
    expect(html).not.toContain("No trips in the last 7 days");
  });
});
