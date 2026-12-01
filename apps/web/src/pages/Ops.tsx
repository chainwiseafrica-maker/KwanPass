import { type ReactNode, lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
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
import { explorerContract } from "@kwanpass/clients/network";
import { formatClock, formatKghs, formatMoney, formatMoneyShort, formatWhen } from "../display";
import { Modal, WakeNotice, useWake } from "../feedback";
import { useClients } from "../useClients";
import { useSignIn } from "../signin";
import { SignInPanel } from "./SignInPanel";
import { Glyph, type GlyphKind } from "../ui";
import { Banner, Shell, TxDetail } from "./Shell";
import { OpsAdmin } from "./OpsAdmin";
import { EarningsChart, type ChartCopy } from "./EarningsChart";
import { newRowIds, rowId } from "../feed-diff";
import { opsAdminGate } from "../gateway";

export const revenueCopy: ChartCopy = {
  noun: ["paid fare", "paid fares"],
  empty: "No fares in the last 7 days.",
  note: "Each bar is one day of fares. Whole cedis. A quiet day stays empty.",
  label: "Fare revenue by day, last 7 days",
};

export function TodayEmpty() {
  return (
    <div className="empty empty-next" data-testid="ops-empty">
      <p className="empty-title">No fares yet today</p>
      <p className="hint">When a bus, train, or taxi is charged, it shows up here.</p>
      <Link className="button secondary" to="/ops/cards">Look up a card</Link>
    </div>
  );
}

const feedKey = (event: LedgerActivity, index: number) => `${event.txHash}-${event.name}-${event.at}-${event.card ?? ""}-${index}`;

const OpsDesk = lazy(() => import("./OpsDesk").then((mod) => ({ default: mod.OpsDesk })));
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
  if (event.name === "settle") return event.instant ? "Instant payout" : "Operator share";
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
      const remainder = split
        ? Math.max(0, 10_000 - (split.operatorBps + split.driverBps + split.unionBps + split.platformBps))
        : null;
      setRows([
        ["Bus fare", formatMoney(cfg.bus_fare)],
        ["Train fare", formatMoney(cfg.train_fare)],
        ["Daily cap", formatMoney(cfg.daily_cap)],
        ["Transfer discount", `${cfg.discount_bps / 100}%`],
        ["Transfer window", `${Number(cfg.window_secs) / 60} min`],
        ["Taxi base", formatMoney(rates.base)],
        ["Taxi per km", formatMoney(rates.perKm)],
        ["Taxi per waiting minute", formatMoney(rates.perMinWait)],
        ["Split in %", split ? `${(split.operatorBps / 100).toFixed(2)} / ${(split.driverBps / 100).toFixed(2)} / ${(split.unionBps / 100).toFixed(2)} / ${(split.platformBps / 100).toFixed(2)}` : "Unread"],
        ["Remainder to operator", remainder !== null ? `${(remainder / 100).toFixed(2)}% (7.5% when 90 / 0 / 1 / 1.5)` : "Unread"],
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
      {rows === null && !error ? <div className="skeleton-line" role="status" aria-busy="true" aria-label="Loading settings" /> : null}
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

function SystemAdminGate({
  clients,
  who,
  children,
}: {
  clients: NonNullable<ReturnType<typeof useClients>["clients"]>;
  who: string | null;
  children: ReactNode;
}) {
  const [state, setState] = useState<"loading" | "ok" | "forbidden">("loading");
  useEffect(() => {
    let stop = false;
    if (!who) {
      setState("forbidden");
      return;
    }
    setState("loading");
    opsAdminGate(clients, who)
      .then(() => { if (!stop) setState("ok"); })
      .catch(() => { if (!stop) setState("forbidden"); });
    return () => { stop = true; };
  }, [clients, who]);
  if (state === "loading") return <div className="skeleton-line" role="status" aria-busy="true" aria-label="Checking admin access" />;
  if (state === "forbidden") {
    return (
      <section className="panel stack" data-testid="admin-only">
        <Banner kind="bad">Admin access only</Banner>
        <p className="hint">Sign in with the admin wallet to open system settings.</p>
        <Link className="button secondary" to="/ops">Back to Today</Link>
      </section>
    );
  }
  return <>{children}</>;
}

function ContractLinks({ clients }: { clients: NonNullable<ReturnType<typeof useClients>["clients"]> }) {
  const contracts = clients.config.contracts;
  const rows = [
    ["Fare engine", contracts.fareEngine],
    ["Taxi tariff", contracts.taxiTariff],
    ["Settlement", contracts.settlement],
    ["KGHS asset", contracts.kghsSac],
  ] as const;
  return (
    <section className="panel stack" aria-label="Contracts">
      <h2>Contracts</h2>
      <ul className="contract-list">
        {rows.map(([name, id]) => (
          <li key={name}>
            <a href={explorerContract(id)}>{name}</a>
            <span className="hint" translate="no"> {id.slice(0, 4)}…{id.slice(-4)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function opsView(pathname: string): "today" | "settlement" | "cards" | "system" {
  if (pathname.endsWith("/settlement")) return "settlement";
  if (pathname.endsWith("/cards")) return "cards";
  if (pathname.endsWith("/system")) return "system";
  return "today";
}

const viewCopy = {
  today: ["Today", "Today", "Revenue, taps, and the latest fares."],
  settlement: ["Settlement", "Settlement", "Who is owed, and the split of each fare."],
  cards: ["Cards", "Cards", "Look up a card, block it, and refund it to the address the owner saved."],
  system: ["System", "System", "Fares, role grants, and the contract links. Admin only."],
} as const;

export function OpsPage() {
  const view = opsView(useLocation().pathname);
  const { clients, error: configError } = useClients();
  const auth = useSignIn(clients, "ops");
  // OpsAdmin signs admin calls with an external wallet; a passkey operator uses the fraud desk.
  const address = auth.signer?.kind === "wallet" ? auth.signer.address : null;
  const [summary, setSummary] = useState<TodaySummary>(empty);
  const [pending, setPending] = useState({ operator: 0n, driver: 0n, union: 0n, platform: 0n });
  const [feed, setFeed] = useState<LedgerActivity[]>([]);
  const [updated, setUpdated] = useState<string | null>(null);
  const [bad, setBad] = useState<string | null>(null);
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
      const rows = activity.filter((event) => event.name !== "topup").slice(0, 8);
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

  const waiting = !updated && !bad;
  const slow = useWake(waiting);
  const [role, title, lede] = viewCopy[view];
  const owed = pending.operator + pending.driver + pending.union + pending.platform;
  const shown = view === "today" ? feed.slice(0, 8) : feed;

  return (
    <Shell
      role={role}
      title={title}
      lede={lede}
      crumbs={false}
    >
      {configError ? <Banner kind="bad">{configError}</Banner> : null}
      {bad ? <Banner kind="bad">{bad}</Banner> : null}
      <div className="ops-board">
        <div className="row">
          <p className="hint grow" data-testid="ops-updated">{updated ? `Updated ${updated}` : "Reading Testnet…"}</p>
          <button className="button secondary" type="button" onClick={() => void refresh()}>Refresh</button>
        </div>
        {waiting ? <WakeNotice show={slow} kind="ledger" /> : null}
        {view === "today" ? (
        <>
        <div className="metrics metrics-four" aria-busy={waiting}>
          <article className="stat stat-hero"><span>Revenue today</span><strong data-testid="ops-revenue">{figure(updated, bad, formatMoneyShort(summary.revenue))}</strong></article>
          <article className="stat"><span>Bus taps</span><strong data-testid="ops-bus">{figure(updated, bad, summary.busTaps)}</strong></article>
          <article className="stat"><span>Train taps</span><strong data-testid="ops-train">{figure(updated, bad, summary.trainTaps)}</strong></article>
          <article className="stat"><span>Taxi trips</span><strong data-testid="ops-taxi">{figure(updated, bad, summary.taxiTrips)}</strong></article>
        </div>
        <section className="panel stack" aria-label="Revenue this week">
          <h2>Last 7 days</h2>
          <EarningsChart
            rows={week}
            copy={{
              ...revenueCopy,
              empty: summary.revenue > 0n
                ? "Today's fares are in. The week chart is still catching up."
                : revenueCopy.empty,
            }}
          />
        </section>
        {updated && owed > 0n ? <p><Link to="/ops/settlement">Money is still pending settlement.</Link></p> : null}
        <section className="panel stack ops-feed">
            <h2>Event feed</h2>
            {!updated && !bad ? <div className="skeleton-line" aria-hidden="true" /> : null}
            {updated && shown.length === 0 ? <TodayEmpty /> : null}
            {fresh.size > 0 ? <p className="visually-hidden" role="status">{fresh.size} new {fresh.size === 1 ? "event" : "events"} on the network</p> : null}
            <ul className="history trips dense" data-testid="ops-feed">
              {shown.map((event, index) => {
                const isNew = fresh.has(rowId(event));
                return (
                  <li key={feedKey(event, index)} className={isNew ? "is-new" : undefined}>
                    <Glyph kind={feedKind(event)} />
                    <button className="tx-open" type="button" onClick={() => setSelected(event)}>
                      <span className="tx-title">
                        {label(event)}
                        {event.card !== undefined ? <span className="tx-card"> · card …{event.card.toString().slice(-4)}</span> : null}
                        {isNew ? <span className="badge new-badge">New</span> : null}
                      </span>
                      <span className="tx-meta">
                        {formatClock(event.at)} UTC
                        {event.discounted ? <span className="badge">Discount</span> : null}
                      </span>
                    </button>
                    <strong>{formatMoneyShort(event.amount)}</strong>
                  </li>
                );
              })}
            </ul>
            {selected ? (
              <Modal open onClose={() => setSelected(null)} labelledBy="feed-title">
                <TxDetail
                  id="feed-title"
                  title={label(selected)}
                  rows={[
                    ["Amount", formatMoney(selected.amount)],
                    ["On Stellar", `${formatKghs(selected.amount)} (1 KGHS = GHS 1)`],
                    ["When", formatWhen(selected.at) || "Pending time"],
                    ["Transfer discount", selected.discounted ? "Applied" : "None"],
                    ...(selected.card !== undefined ? [["Card", `…${selected.card.toString().slice(-4)}`] as [string, string]] : []),
                  ]}
                />
              </Modal>
            ) : null}
        </section>
        </>
        ) : null}
        {view === "settlement" ? (
        <div className="stack">
          <section className="panel stack">
            <h2>Pending settlement</h2>
            <table className="data-table">
              <caption className="visually-hidden">Pending settlement</caption>
              <tbody>
                <tr><th scope="row">Operator</th><td className="num" data-testid="pending-operator">{figure(updated, bad, formatMoneyShort(pending.operator))}</td></tr>
                <tr><th scope="row">Driver</th><td className="num" data-testid="pending-driver">{figure(updated, bad, formatMoneyShort(pending.driver))}</td></tr>
                <tr><th scope="row">Union</th><td className="num">{figure(updated, bad, formatMoneyShort(pending.union))}</td></tr>
                <tr><th scope="row">Platform</th><td className="num">{figure(updated, bad, formatMoneyShort(pending.platform))}</td></tr>
                <tr>
                  <th scope="row">Total pending</th>
                  <td className="num" data-testid="pending-total">{figure(updated, bad, formatMoneyShort(owed))}</td>
                </tr>
                {updated && summary.revenue > 0n ? (
                  <tr data-testid="settlement-remainder">
                    <th scope="row">Fares today (for check)</th>
                    <td className="num">{formatMoneyShort(summary.revenue)}</td>
                  </tr>
                ) : null}
              </tbody>
            </table>
            {updated && owed > 0n && summary.revenue > 0n && owed !== summary.revenue ? (
              <p className="hint" data-testid="settlement-remainder-note">
                Pending ({formatMoneyShort(owed)}) and today&apos;s fares ({formatMoneyShort(summary.revenue)}) can differ when some fares already settled. Remainder stays with the operator share on-chain.
              </p>
            ) : null}
          </section>
          <SignInPanel auth={auth} title={auth.signer ? "Operator" : "Operator sign-in"} who="operator" passkeyName="KwanPass operator" allowWallet />
          {clients ? <OpsAdmin clients={clients} demo={address === null} address={address} onDone={() => void refresh()} focus="withdraw" /> : null}
          <Suspense fallback={<div className="panel skeleton-block" role="status" aria-label="Loading settlement split">Loading settlement</div>}>
            <SettlementBoard feed={feed} />
          </Suspense>
        </div>
        ) : null}
        {view === "cards" ? (
          <div className="stack">
            <SignInPanel auth={auth} title={auth.signer ? "Operator" : "Operator sign-in"} who="operator" passkeyName="KwanPass operator" />
            {clients && auth.signer?.kind === "passkey" ? (
              <Suspense fallback={<div className="panel skeleton-block" role="status" aria-busy="true" aria-label="Loading the card desk">Loading the card desk</div>}>
                <OpsDesk clients={clients} address={auth.signer.address} onDone={() => void refresh()} />
              </Suspense>
            ) : (
              <p className="hint">Sign in with the operator passkey to look up, block, or refund a card.</p>
            )}
          </div>
        ) : null}
        {view === "system" ? (
          <div className="stack">
            <p className="env-pill">Testnet</p>
            <SignInPanel auth={auth} title="Admin sign-in" who="operator" passkeyName="KwanPass operator" allowWallet />
            {clients ? (
              <SystemAdminGate clients={clients} who={address}>
                <ContractLinks clients={clients} />
                <AdminSettings clients={clients} />
                <OpsAdmin clients={clients} demo={address === null} address={address} onDone={() => void refresh()} focus="settings" />
              </SystemAdminGate>
            ) : (
              <p className="hint" role="status">Reading the network.</p>
            )}
          </div>
        ) : null}
      </div>
    </Shell>
  );
}
