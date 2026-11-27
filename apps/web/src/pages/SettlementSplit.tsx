import { motion, useReducedMotion } from "framer-motion";
import { BUS_SPLIT, TAXI_SPLIT, explorerTx, formatGhs, splitFare, type LedgerActivity, type SplitAmounts } from "@kwanpass/clients";

/** Canonical Testnet bus tap. The worked example links here when the feed is empty. */
const BUS_TAP = "96dcc874ba2edde7a3dae45f0b9c08fe96909cf8acdc5cd6060ccaca693a54c1";

type Leg = readonly [string, bigint];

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
  return (
    <motion.article
      className="split-glass"
      data-testid="settlement-split"
      initial={reduce ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduce ? 0 : 0.45, delay: reduce ? 0 : index * 0.06 }}
    >
      <header>
        <span>{label}</span>
        <strong>{formatGhs(amount)} KGHS</strong>
      </header>
      <ul>
        {parts.map(([name, value]) => {
          const raw = total <= 0n ? 0 : Number((value * 1000n) / total) / 10;
          const share = value > 0n ? Math.max(raw, 18) : 0;
          return (
            <li key={name}>
              <span>{name}</span>
              <span className="split-track" aria-hidden="true">
                <motion.i
                  initial={reduce ? { width: `${share}%` } : { width: "0%" }}
                  animate={{ width: `${share}%` }}
                  transition={{ duration: reduce ? 0 : 0.7, ease: "easeOut", delay: reduce ? 0 : 0.12 }}
                />
              </span>
              <strong>{formatGhs(value)}</strong>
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
  const live = feed.flatMap((event) => {
    if (event.name === "taxi") {
      return [{ key: `${event.txHash}-taxi`, label: "Taxi fare", amount: event.amount, taxi: true, hash: event.txHash }];
    }
    if (event.name === "tap") {
      const train = event.mode === 2;
      const label = train
        ? event.discounted
          ? "Train fare · transfer discount"
          : "Train fare"
        : "Bus fare";
      return [{ key: `${event.txHash}-tap`, label, amount: event.amount, taxi: false, hash: event.txHash }];
    }
    return [];
  }).slice(0, 4);

  return (
    <section className="panel stack" aria-label="Settlement split">
      <h2>Settlement split</h2>
      <p className="hint">
        A 5.00 bus fare pays the operator, the union, and the platform. A taxi pays the driver 97.5% in the same transaction. Taxis are charged in full and do not use the daily cap.
      </p>
      {live.length === 0 ? (
        <SplitCard
          amount={50_000_000n}
          label="Bus fare · worked example"
          parts={legs(50_000_000n, false)}
          hash={BUS_TAP}
          index={0}
        />
      ) : (
        live.map((item, index) => (
          <SplitCard
            key={item.key}
            amount={item.amount}
            label={item.label}
            parts={legs(item.amount, item.taxi)}
            hash={item.hash}
            index={index}
          />
        ))
      )}
    </section>
  );
}
