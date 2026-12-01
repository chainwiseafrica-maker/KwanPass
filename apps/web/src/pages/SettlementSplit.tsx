import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { BUS_SPLIT, TAXI_SPLIT, explorerTx, splitFare, type LedgerActivity, type SplitAmounts } from "@kwanpass/clients";
import { formatMoneyShort, formatSplitParts } from "../display";

type Leg = readonly [string, bigint];

/** Width of a settlement bar as a percent of the fare. Zero when the leg is empty. */
export function barPercent(value: bigint, total: bigint): number {
  if (value <= 0n || total <= 0n) return 0;
  return Number((value * 10_000n) / total) / 100;
}

function legs(amount: bigint, taxi: boolean): Leg[] {
  const split: SplitAmounts = splitFare(amount, taxi ? TAXI_SPLIT : BUS_SPLIT);
  if (taxi) {
    return [
      ["Driver", split.operator + split.driver],
      ["Union", split.union],
      ["Platform", split.platform],
    ];
  }
  return [
    ["Operator", split.operator],
    ["Union", split.union],
    ["Platform", split.platform],
  ];
}

function ShareBar({ share }: { share: number }) {
  const reduce = useReducedMotion();
  const [drawn, setDrawn] = useState(reduce ? share : 0);
  useEffect(() => {
    if (reduce) {
      setDrawn(share);
      return;
    }
    const frame = requestAnimationFrame(() => setDrawn(share));
    return () => cancelAnimationFrame(frame);
  }, [reduce, share]);
  return (
    <span className="split-track" aria-hidden="true">
      <i className={share > 0 ? "has-share" : undefined} style={{ width: `${drawn}%` }} />
    </span>
  );
}

export function SplitCard({
  amount,
  label,
  parts,
  hash,
  index,
}: {
  amount: bigint;
  label: string;
  parts: readonly Leg[];
  hash?: string;
  index: number;
}) {
  const reduce = useReducedMotion();
  const total = parts.reduce((sum, [, value]) => sum + value, 0n);
  const shown = formatSplitParts(parts, amount);
  return (
    <motion.article
      className="split-glass"
      data-testid="settlement-split"
      initial={reduce ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduce ? 0 : 0.35, delay: reduce ? 0 : Math.min(index, 2) * 0.04 }}
    >
      <header>
        <span>{label}</span>
        <strong>{formatMoneyShort(amount)}</strong>
      </header>
      <ul>
        {parts.map(([name, value], index) => {
          const share = barPercent(value, total);
          return (
            <li key={name}>
              <span>{name}</span>
              <ShareBar share={share} />
              <strong>{shown[index]?.text ?? formatMoneyShort(value)}</strong>
            </li>
          );
        })}
      </ul>
      {hash ? (
        <a href={explorerTx(hash)} target="_blank" rel="noreferrer">
          {hash.slice(0, 8)}…{hash.slice(-4)} on Stellar Expert
        </a>
      ) : null}
    </motion.article>
  );
}

export function SettlementBoard({ feed }: { feed: LedgerActivity[] }) {
  const live = feed.flatMap((event, index) => {
    if (event.name === "taxi") {
      return [{ key: `${event.txHash}-taxi-${index}`, label: "Taxi fare", amount: event.amount, taxi: true, hash: event.txHash }];
    }
    if (event.name === "tap") {
      const train = event.mode === 2;
      const label = train
        ? event.discounted
          ? "Train fare · transfer discount"
          : "Train fare"
        : "Bus fare";
      return [{ key: `${event.txHash}-tap-${event.card ?? "x"}-${event.mode ?? 0}-${index}`, label, amount: event.amount, taxi: false, hash: event.txHash }];
    }
    return [];
  }).slice(0, 4);

  if (live.length === 0) {
    return (
      <section className="stack split-section" aria-label="Settlement split">
        <h2>Settlement split</h2>
        <div className="empty empty-next">
          <p className="empty-title">No fares yet today.</p>
          <p className="hint">The split appears after the first bus, train, or taxi charge.</p>
        </div>
      </section>
    );
  }

  const cards = live;
  const totals = cards.reduce(
    (sum, item) => {
      const parts = legs(item.amount, item.taxi);
      if (item.taxi) sum.driver += parts[0][1];
      else sum.operator += parts[0][1];
      sum.union += parts[1][1];
      sum.platform += parts[2][1];
      sum.fare += item.amount;
      return sum;
    },
    { operator: 0n, driver: 0n, union: 0n, platform: 0n, fare: 0n },
  );
  // Printed 2-dp totals must sum to the fares (remainder on operator).
  const shownTotals = formatSplitParts(
    [
      ["Operator", totals.operator],
      ["Driver", totals.driver],
      ["Union", totals.union],
      ["Platform", totals.platform],
    ],
    totals.fare,
  );
  const latest = cards[0];

  return (
    <section className="stack split-section" aria-label="Settlement split">
      <div className="split-intro">
        <h2>Settlement split</h2>
        <p className="hint">
          A 5.00 bus fare pays the operator, the union, and the platform. A taxi pays the driver in the same transaction. Taxis are charged in full and do not use the daily cap.
        </p>
      </div>
      <div className="split-totals" data-testid="split-totals">
        <article className="stat"><span>Operator</span><strong>{shownTotals[0]?.text ?? formatMoneyShort(totals.operator)}</strong></article>
        <article className="stat"><span>Driver</span><strong>{shownTotals[1]?.text ?? formatMoneyShort(totals.driver)}</strong></article>
        <article className="stat"><span>Union</span><strong>{shownTotals[2]?.text ?? formatMoneyShort(totals.union)}</strong></article>
        <article className="stat"><span>Platform</span><strong>{shownTotals[3]?.text ?? formatMoneyShort(totals.platform)}</strong></article>
      </div>
      {latest?.hash ? (
        <p className="hint split-latest">
          Latest fare{" "}
          <a href={explorerTx(latest.hash)} target="_blank" rel="noreferrer">
            {latest.hash.slice(0, 8)}…{latest.hash.slice(-4)} on Stellar Expert
          </a>
        </p>
      ) : null}
      <div className={`split-grid${cards.length === 1 ? " is-single" : ""}`}>
        {cards.map((item, index) => (
          <SplitCard
            key={item.key}
            amount={item.amount}
            label={item.label}
            parts={legs(item.amount, item.taxi)}
            hash={item.hash}
            index={index}
          />
        ))}
      </div>
    </section>
  );
}
