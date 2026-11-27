import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import {
  explorerTx,
  formatGhs,
  loadActivity,
  parseLedgerTime,
  readCfg,
  readPending,
  summarizeToday,
  type LedgerActivity,
  type TodaySummary,
} from "@kwanpass/clients";
import { demoReady, requestCashout, type CashoutResult } from "../api";
import { WakeNotice, useWake } from "../feedback";
import { useClients } from "../useClients";
import { connectWallet } from "../wallet";
import { Glyph, type GlyphKind } from "../ui";
import { CashoutReceipt } from "./CashoutReceipt";
import { Banner, Shell } from "./Shell";
import { OpsAdmin } from "./OpsAdmin";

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

const lockedAdmin = [
  ["Fares and cap", "Bus fare, train fare, the daily cap, and the transfer window."],
  ["Taxi tariff", "Base fare, the per-kilometre rate, and waiting time."],
  ["Validator", "Which account may charge a bus or train tap."],
  ["Split", "How each fare is divided, in basis points."],
  ["Card block", "Stop a lost card from paying."],
  ["Operator withdraw", "On-chain withdraw stays off the public demo. It needs the admin token."],
] as const;

function LockedAdmin() {
  return (
    <div className="ops-admin-grid" aria-label="Admin controls">
      {lockedAdmin.map(([title, text]) => (
        <section className="panel lock-card" key={title}>
          <h2>{title}</h2>
          <p className="hint">{text}</p>
          <p className="lock-note">Locked. These changes need the admin token and stay off the public demo.</p>
        </section>
      ))}
    </div>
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
      setFeed(activity.filter((event) => event.name !== "topup").slice(0, 12));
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

  useEffect(() => {
    demoReady().then(setReady).catch(() => setReady("Demo mode is not configured."));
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
      role="Ops"
      title="Live network"
      lede="Today’s taps, fares, and what Testnet has settled."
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
          <article className="stat stat-hero"><span>Revenue today</span><strong data-testid="ops-revenue">{figure(updated, bad, formatGhs(summary.revenue))}</strong></article>
          <article className="stat"><span>Bus taps</span><strong data-testid="ops-bus">{figure(updated, bad, summary.busTaps)}</strong></article>
          <article className="stat"><span>Train taps</span><strong data-testid="ops-train">{figure(updated, bad, summary.trainTaps)}</strong></article>
          <article className="stat"><span>Taxi trips</span><strong data-testid="ops-taxi">{figure(updated, bad, summary.taxiTrips)}</strong></article>
          <article className="stat"><span>Discounts</span><strong data-testid="ops-discount">{figure(updated, bad, `${summary.discountCount} · ${formatGhs(summary.discountValue)}`)}</strong></article>
          <article className="stat"><span>Operator credited</span><strong data-testid="ops-operator">{figure(updated, bad, formatGhs(summary.operator))}</strong></article>
          <article className="stat"><span>Driver credited</span><strong>{figure(updated, bad, formatGhs(summary.driver))}</strong></article>
          <article className="stat"><span>Union + platform</span><strong>{figure(updated, bad, formatGhs(summary.union + summary.platform))}</strong></article>
        </div>
        <div className="ops-split">
        <section className="panel stack ops-feed">
            <h2>Event feed</h2>
            {!updated && !bad ? <div className="skeleton-line" aria-hidden="true" /> : null}
            {updated && feed.length === 0 ? (
              <div className="empty">
                <p>No contract events in the recent ledgers yet.</p>
                <p className="hint">Bus taps, the discounted train, and the taxi will show up here.</p>
              </div>
            ) : null}
            <ul className="history trips" data-testid="ops-feed">
              {feed.map((event, index) => (
                <li key={`${event.txHash}-${event.name}-${index}`}>
                  <Glyph kind={feedKind(event)} />
                  <span>
                    {label(event)}
                    {event.card !== undefined ? ` · card ${event.card.toString()}` : ""}
                    {event.discounted ? <span className="badge">Discount</span> : null}
                  </span>
                  <strong>{formatGhs(event.amount)}</strong>
                  <a href={explorerTx(event.txHash)} target="_blank" rel="noreferrer">{event.txHash.slice(0, 8)}… on Stellar Expert</a>
                </li>
              ))}
            </ul>
        </section>
        <div className="stack">
          <section className="panel stack">
            <h2>Pending settlement</h2>
            <dl className="receipt-dl">
              <dt>Operator</dt><dd data-testid="pending-operator">{formatGhs(pending.operator)} KGHS</dd>
              <dt>Driver</dt><dd data-testid="pending-driver">{formatGhs(pending.driver)} KGHS</dd>
              <dt>Union</dt><dd>{formatGhs(pending.union)} KGHS</dd>
              <dt>Platform</dt><dd>{formatGhs(pending.platform)} KGHS</dd>
            </dl>
          </section>
          <section className="panel stack">
            <h2>Operator cash out</h2>
            <p className="hint">Withdraws the operator pending balance on Testnet, then writes a sandbox MoMo receipt.</p>
            <label>
              MoMo number
              <input data-testid="ops-phone" inputMode="tel" value={phone} onChange={(event) => setPhone(event.target.value)} />
            </label>
            <button className="button" type="button" data-testid="ops-cashout" disabled={cashBusy} onClick={() => void cashOut()}>
              {cashBusy ? "Submitting…" : "Cash out to MoMo"}
            </button>
            {receipt ? <CashoutReceipt result={receipt} /> : null}
          </section>
          <section className="panel stack ops-controls">
            <div className="stack ops-controls-copy">
              <h2>Network controls</h2>
              <p className="hint">Fares, the validator, and the split are read from the ledger. Changing them is an admin action.</p>
              {demo ? (
                <p className="ops-lock" data-testid="ops-locked">
                  Admin controls are locked on the public demo. Fares and taps still run on Stellar Testnet.
                </p>
              ) : null}
              <label className="check">
                <input type="checkbox" checked={demo} onChange={(event) => setDemo(event.target.checked)} />
                Demo mode
              </label>
              {!demo && ready ? <Banner kind="warn">{ready}</Banner> : null}
            </div>
            <button className="button secondary" type="button" onClick={() => void connect()}>
              {address ? `Wallet ${address.slice(0, 4)}…${address.slice(-4)}` : "Connect admin wallet"}
            </button>
          </section>
        </div>
        </div>
        <Suspense fallback={<div className="panel skeleton-block" aria-label="Loading settlement split" />}>
          <SettlementBoard feed={feed} />
        </Suspense>
        {demo ? <LockedAdmin /> : !clients && !configError ? (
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
