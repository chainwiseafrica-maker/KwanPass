import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import {
  MAX_HISTORY_DAYS,
  loadActivity,
  revenueByDay,
  parseLedgerTime,
  readCfg,
  readPending,
  readSplit,
  readTariff,
  readValidator,
  summarizeToday,
  type DayEarnings,
  type LedgerActivity,
  type TodaySummary,
} from "@kwanpass/clients";
import { demoReady, requestCashout, type CashoutResult } from "../api";
import { formatClock, formatMoney, formatWhen } from "../display";
import { Modal, WakeNotice, useWake } from "../feedback";
import { useClients } from "../useClients";
import { connectWallet } from "../wallet";
import { Glyph, type GlyphKind } from "../ui";
import { CashoutReceipt } from "./CashoutReceipt";
import { Banner, Shell, TxDetail, TxLink } from "./Shell";
import { OpsAdmin } from "./OpsAdmin";
import { EarningsChart, type ChartCopy } from "./EarningsChart";
import { newRowIds, rowId } from "../feed-diff";

const revenueCopy: ChartCopy = {
  noun: ["paid fare", "paid fares"],
  empty: "No fares in the last 7 days.",
  note: "Bus and train taps plus taxi trips, by UTC day, read from the fare contracts. Whole cedis shown on the bars.",
  label: "Fare revenue by day, last 7 days",
};

const feedKey = (event: LedgerActivity, index: number) => `${event.txHash}-${event.name}-${event.at}-${event.card ?? ""}-${index}`;

const SettlementBoard = lazy(() => import("./SettlementSplit").then((mod) => ({ default: mod.SettlementBoard })));

const empty: TodaySummary = {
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

function feedKind(event: LedgerActivity): GlyphKind {
  if (event.name === "tap" && event.mode === 2) return "train";
  if (event.name === "tap") return "bus";
  if (event.name === "taxi") return "taxi";
  if (event.name === "withdraw") return "withdraw";
  if (event.name === "topup") return "topup";
  return "settle";
}

function figure(updated: string | null, bad: string | null, value: string | number) {
  if (!updated && !bad) return <span className="skeleton" />;
  return value;
}

function label(event: LedgerActivity): string {
  if (event.name === "tap" && event.mode === 2) return "Train tap";
  if (event.name === "tap") return "Bus tap";
  if (event.name === "taxi") return "Taxi trip";
  if (event.name === "settle") return event.instant ? "Instant payout" : "Operator accrual";
  if (event.name === "withdraw") return "Withdraw";
  return "Top up";
}

function AdminSettings({ clients }: { clients: NonNullable<ReturnType<typeof useClients>["clients"]> }) {
  const [rows, setRows] = useState<Array<[string, string]> | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let stop = false;
    const accounts = clients.config.accounts;
    const tariff = clients.config.tariff;
    Promise.all([
      readCfg(clients),
      readTariff(clients, tariff.version, tariff.mode),
      readSplit(clients, accounts.operator).catch(() => null),
      readValidator(clients, accounts.validator).catch(() => null),
    ]).then(([cfg, rates, split, validator]) => {
      if (stop) return;
      setRows([
        ["Bus fare", formatMoney(cfg.bus_fare)],
        ["Train fare", formatMoney(cfg.train_fare)],
        ["Daily cap", formatMoney(cfg.daily_cap)],
        ["Transfer discount", `${cfg.discount_bps / 100}%`],
        ["Transfer window", `${Number(cfg.window_secs) / 60} min`],
        ["Taxi base", formatMoney(rates.base)],
        ["Taxi per km", formatMoney(rates.perKm)],
        ["Taxi per waiting minute", formatMoney(rates.perMinWait)],
        ["Split bps", split ? `${split.operatorBps} / ${split.driverBps} / ${split.unionBps} / ${split.platformBps}` : "Unread"],
        ["Validator", validator ? `${validator.active ? "Active" : "Inactive"} · ${validator.operator.slice(0, 4)}…${validator.operator.slice(-4)}` : "Unread"],
      ]);
    }).catch((reason: unknown) => {
      if (!stop) setError(reason instanceof Error ? reason.message : "Settings could not be read.");
    });
    return () => {
      stop = true;
    };
  }, [clients]);
  return (
    <section className="panel stack" aria-label="Admin settings">
      <h2>Admin settings</h2>
      <p className="lock-note">Read from the ledger. Changes stay with the operator wallet.</p>
      {error ? <Banner kind="bad">{error}</Banner> : null}
      {rows === null && !error ? <div className="skeleton-line" aria-busy="true" aria-label="Loading settings" /> : null}
      {rows ? (
        <table className="data-table">
          <caption className="visually-hidden">Current network settings</caption>
          <tbody>
            {rows.map(([name, value]) => (
              <tr key={name}>
                <th scope="row">{name}</th>
                <td>{value} <span className="badge">Read only</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </section>
  );
}

export function OpsPage() {
  const { clients, error: configError } = useClients();
  const [demo, setDemo] = useState(true);
  const [address, setAddress] = useState<string | null>(null);
  const [summary, setSummary] = useState<TodaySummary>(empty);
  const [pending, setPending] = useState({ operator: 0n, driver: 0n, union: 0n, platform: 0n });
  const [feed, setFeed] = useState<LedgerActivity[]>([]);
  const [updated, setUpdated] = useState<string | null>(null);
  const [bad, setBad] = useState<string | null>(null);
  const [ready, setReady] = useState<string | null>(null);
  const [phone, setPhone] = useState("0244123456");
  const [cashBusy, setCashBusy] = useState(false);
  const [receipt, setReceipt] = useState<CashoutResult | null>(null);
  const [selected, setSelected] = useState<LedgerActivity | null>(null);
  const [week, setWeek] = useState<DayEarnings[] | null>(null);
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set());
  const known = useRef<Set<string> | null>(null);

  const refresh = useCallback(async () => {
    if (!clients) return;
    try {
      const latest = await clients.server.getLatestLedger();
      const day = Number(parseLedgerTime(latest.closeTime) / 86_400n);
      const [activity, cfg, operator, driver, union, platform] = await Promise.all([
        loadActivity(clients),
        readCfg(clients),
        readPending(clients, clients.config.accounts.operator),
        readPending(clients, clients.config.accounts.driver),
        readPending(clients, clients.config.accounts.union),
        readPending(clients, clients.config.accounts.platform),
      ]);
      setSummary(summarizeToday(activity, day, cfg.train_fare));
      setPending({ operator, driver, union, platform });
      const rows = activity.filter((event) => event.name !== "topup").slice(0, 40);
      // Highlight rows that were not on the previous read. The first read is the baseline.
      const { ids, added } = newRowIds(known.current, rows);
      if (added.size > 0) {
        setFresh(added);
        window.setTimeout(() => setFresh(new Set()), 8000);
      }
      known.current = ids;
      setFeed(rows);
      setUpdated(new Date().toLocaleTimeString());
      setBad(null);
    } catch (error) {
      setBad(error instanceof Error ? error.message : "The dashboard could not refresh.");
    }
  }, [clients]);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 12_000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  // Seven days of revenue is read once a minute. Today's feed polls every 12 s.
  useEffect(() => {
    if (!clients) return;
    let stop = false;
    const read = () => {
      loadActivity(clients, Date.now(), MAX_HISTORY_DAYS)
        .then((events) => { if (!stop) setWeek(revenueByDay(events, Date.now())); })
        .catch(() => { if (!stop) setWeek((current) => current ?? []); });
    };
    read();
    const timer = window.setInterval(read, 60_000);
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
  }, [clients]);

  useEffect(() => {
    demoReady().then(setReady).catch(() => setReady("The signer is not available."));
  }, []);

  async function cashOut() {
    setCashBusy(true);
    setBad(null);
    setReceipt(null);
    try {
      const result = await requestCashout({ role: "operator", phone });
      setReceipt(result);
      await refresh();
    } catch (error) {
      setBad(error instanceof Error ? error.message : "Cash out failed.");
    } finally {
      setCashBusy(false);
    }
  }

  async function connect() {
    try {
      setAddress(await connectWallet());
      setDemo(false);
    } catch (error) {
      setBad(error instanceof Error ? error.message : "The wallet did not connect.");
    }
  }

  const waiting = !updated && !bad;
  const slow = useWake(waiting);

  return (
    <Shell
      role="Operations"
      title="Today"
      lede="Taps, fares, and what has settled on the network."
    >
      {configError ? <Banner kind="bad">{configError}</Banner> : null}
      {bad ? <Banner kind="bad">{bad}</Banner> : null}
      <div className="ops-board">
        <div className="row">
          <p className="hint grow" data-testid="ops-updated">{updated ? `Updated ${updated}` : "Reading Testnet…"}</p>
          <button className="button secondary" type="button" onClick={() => void refresh()}>Refresh</button>
        </div>
        {waiting ? <WakeNotice show={slow} kind="ledger" /> : null}
        <div className="metrics" aria-busy={waiting}>
          <article className="stat stat-hero"><span>Revenue today</span><strong data-testid="ops-revenue">{figure(updated, bad, formatMoney(summary.revenue))}</strong></article>
          <article className="stat"><span>Bus taps</span><strong data-testid="ops-bus">{figure(updated, bad, summary.busTaps)}</strong></article>
          <article className="stat"><span>Train taps</span><strong data-testid="ops-train">{figure(updated, bad, summary.trainTaps)}</strong></article>
          <article className="stat"><span>Taxi trips</span><strong data-testid="ops-taxi">{figure(updated, bad, summary.taxiTrips)}</strong></article>
          <article className="stat"><span>Discounts</span><strong data-testid="ops-discount">{figure(updated, bad, `${summary.discountCount} · ${formatMoney(summary.discountValue)}`)}</strong></article>
          <article className="stat"><span>Operator credited</span><strong data-testid="ops-operator">{figure(updated, bad, formatMoney(summary.operator))}</strong></article>
          <article className="stat"><span>Driver credited</span><strong>{figure(updated, bad, formatMoney(summary.driver))}</strong></article>
          <article className="stat"><span>Union + platform</span><strong>{figure(updated, bad, formatMoney(summary.union + summary.platform))}</strong></article>
        </div>
        <section className="panel stack" aria-label="Revenue this week">
          <h2>Last 7 days</h2>
          <EarningsChart rows={week} copy={revenueCopy} />
        </section>
        <div className="ops-split">
        <section className="panel stack ops-feed">
            <h2>Event feed</h2>
            {!updated && !bad ? <div className="skeleton-line" aria-hidden="true" /> : null}
            {updated && feed.length === 0 ? (
              <div className="empty">
                <p className="empty-title">No trips yet today</p>
                <p className="hint">Bus taps, a discounted train, and taxi fares show up here.</p>
              </div>
            ) : null}
            {fresh.size > 0 ? <p className="visually-hidden" role="status">{fresh.size} new {fresh.size === 1 ? "event" : "events"} on the network</p> : null}
            <ul className="history trips dense" data-testid="ops-feed">
              {feed.map((event, index) => {
                const isNew = fresh.has(rowId(event));
                return (
                  <li key={feedKey(event, index)} className={isNew ? "is-new" : undefined}>
                    <Glyph kind={feedKind(event)} />
                    <button className="tx-open" type="button" onClick={() => setSelected(event)}>
                      <span className="tx-title">
                        {label(event)}
                        {event.card !== undefined ? <span className="tx-card"> · card {event.card.toString()}</span> : null}
                        {isNew ? <span className="badge new-badge">New</span> : null}
                      </span>
                      <span className="tx-meta">
                        {formatClock(event.at)} UTC
                        {event.discounted ? <span className="badge">Discount</span> : null}
                      </span>
                    </button>
                    <strong>{formatMoney(event.amount)}</strong>
                    <TxLink hash={event.txHash} />
                  </li>
                );
              })}
            </ul>
            {selected ? (
              <Modal open onClose={() => setSelected(null)} labelledBy="feed-title">
                <TxDetail
                  id="feed-title"
                  title={label(selected)}
                  hash={selected.txHash}
                  rows={[
                    ["Amount", formatMoney(selected.amount)],
                    ["When", formatWhen(selected.at) || "Pending time"],
                    ["Transfer discount", selected.discounted ? "Applied" : "None"],
                    ...(selected.card !== undefined ? [["Card", selected.card.toString()] as [string, string]] : []),
                  ]}
                />
              </Modal>
            ) : null}
        </section>
        <div className="stack">
          <section className="panel stack">
            <h2>Pending settlement</h2>
            <table className="data-table">
              <caption className="visually-hidden">Pending settlement</caption>
              <tbody>
                <tr><th scope="row">Operator</th><td className="num" data-testid="pending-operator">{figure(updated, bad, formatMoney(pending.operator))}</td></tr>
                <tr><th scope="row">Driver</th><td className="num" data-testid="pending-driver">{figure(updated, bad, formatMoney(pending.driver))}</td></tr>
                <tr><th scope="row">Union</th><td className="num">{figure(updated, bad, formatMoney(pending.union))}</td></tr>
                <tr><th scope="row">Platform</th><td className="num">{figure(updated, bad, formatMoney(pending.platform))}</td></tr>
              </tbody>
            </table>
          </section>
          <section className="panel stack">
            <h2>Operator cash out</h2>
            {demo ? (
              <p className="lock-note" data-testid="ops-cashout">Cash out sends a balance to MoMo. On Stellar Testnet that payout is simulated, and it stays off this page.</p>
            ) : (
              <>
                <label>
                  MoMo number
                  <input data-testid="ops-phone" inputMode="tel" value={phone} onChange={(event) => setPhone(event.target.value)} />
                </label>
                <button className="button" type="button" disabled={cashBusy} onClick={() => void cashOut()}>
                  {cashBusy ? "Submitting…" : "Cash out to MoMo"}
                </button>
                {receipt ? <CashoutReceipt result={receipt} /> : null}
              </>
            )}
          </section>
          <details className="fold">
            <summary>Advanced</summary>
            <p className="ops-lock" data-testid="ops-locked">
              These controls stay with the operator wallet. Fares and taps keep running on Stellar Testnet.
            </p>
            <label className="check">
              <input type="checkbox" checked={demo} onChange={(event) => setDemo(event.target.checked)} />
              Sign from this service
            </label>
            <p className="hint">Turn this off to connect the operator wallet and edit fares.</p>
            {!demo && ready ? <Banner kind="warn">{ready}</Banner> : null}
            <button className="button secondary" type="button" onClick={() => void connect()}>
              {address ? `Wallet ${address.slice(0, 4)}…${address.slice(-4)}` : "Connect operator wallet"}
            </button>
          </details>
        </div>
        </div>
        <Suspense fallback={<div className="panel skeleton-block" aria-label="Loading settlement split" />}>
          <SettlementBoard feed={feed} />
        </Suspense>
        {clients ? <AdminSettings clients={clients} /> : null}
        {demo ? null : !clients && !configError ? (
          <div className="ops-admin-grid" aria-busy="true" aria-label="Loading network controls">
            <div className="panel skeleton-block" />
            <div className="panel skeleton-block" />
            <div className="panel skeleton-block" />
          </div>
        ) : clients ? <OpsAdmin clients={clients} demo={demo} address={address} onDone={() => void refresh()} /> : null}
      </div>
    </Shell>
  );
}
