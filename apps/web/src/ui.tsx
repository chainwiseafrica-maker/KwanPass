import { useEffect, useState } from "react";
import { capLeft, capShare } from "./cap-progress";
import { formatKghs, formatMoney, formatMoneyShort, KGHS_NOTE } from "./display";

export type { GlyphKind } from "./glyph";
export { Glyph } from "./glyph";

export function CapMeter({ spent, cap }: { spent: bigint | null; cap: bigint }) {
  const share = spent === null ? 0 : capShare(spent, cap);
  const tone = share >= 90 ? "hot" : share >= 70 ? "warm" : "ok";
  const [drawn, setDrawn] = useState(0);
  useEffect(() => {
    if (spent === null) {
      setDrawn(0);
      return;
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setDrawn(share);
      return;
    }
    setDrawn(0);
    const frame = requestAnimationFrame(() => setDrawn(share));
    return () => cancelAnimationFrame(frame);
  }, [share, spent]);

  if (spent === null) {
    return (
      <section className="panel cap" data-testid="cap-progress" aria-busy="true" aria-label="Daily cap">
        <p className="eyebrow">Bus and train today</p>
        <p className="hint">Bus and train share a daily cap. A taxi is charged in full and does not use this cap.</p>
        <div className="skeleton bar" />
        <div className="skeleton-line" />
      </section>
    );
  }
  const left = capLeft(spent, cap);
  return (
    <section className="panel cap" data-testid="cap-progress">
      <div className="cap-head">
        <p className="eyebrow">Daily cap</p>
        <strong>{formatMoney(left)} left</strong>
      </div>
      <p className="hint">A taxi is charged in full and does not use this cap.</p>
      <div
        className={`cap-track ${tone}`}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(share)}
        aria-label="Daily cap used"
      >
        <span className={share === 0 ? "is-zero" : undefined} style={share === 0 ? undefined : { width: `${drawn}%` }} />
      </div>
      <div className="cap-scale" aria-hidden="true">
        <span>0</span>
        <span>{formatMoney(cap / 2n)}</span>
        <span>{formatMoney(cap)}</span>
      </div>
      <p className="hint">
        {formatMoney(spent)} of {formatMoney(cap)} used on bus and train.
      </p>
    </section>
  );
}

/**
 * The one way to print an amount. `ghs` is the rider-facing unit (fares, balances, payouts); `kghs` is the on-chain
 * unit and is only for the wallet page, top-up confirmations and transaction details. `short` rounds to 2 decimals
 * for dashboards; the default keeps exact meter precision (for example a 7 m taxi quote).
 */
export function Money({ value, unit = "ghs", short = false }: { value: bigint; unit?: "ghs" | "kghs"; short?: boolean }) {
  const text = unit === "kghs" ? formatKghs(value) : short ? formatMoneyShort(value) : formatMoney(value);
  return <span className="money" translate="no">{text}</span>;
}

/** Small note for screens that show both units. */
export function KghsNote() {
  return <p className="hint kghs-note" data-testid="kghs-note">{KGHS_NOTE}</p>;
}
