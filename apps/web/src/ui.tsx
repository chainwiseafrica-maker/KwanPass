import { useEffect, useState, type ReactNode } from "react";
import { formatGhs } from "@kwanpass/clients";
import { capLeft, capShare } from "./cap-progress";

export type GlyphKind = "bus" | "train" | "taxi" | "topup" | "settle" | "withdraw";

function icon(children: ReactNode) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  );
}

const marks: Record<GlyphKind, ReactNode> = {
  bus: icon(
    <>
      <rect x="3.5" y="5" width="17" height="11" rx="2" />
      <path d="M3.5 11h17M7 16v2.5M17 16v2.5M7.5 13.5h.01M16.5 13.5h.01" />
    </>,
  ),
  train: icon(
    <>
      <rect x="6" y="3" width="12" height="14" rx="3" />
      <path d="M6 11h12M9 17l-2 4M15 17l2 4M9.5 7.5h.01M14.5 7.5h.01" />
    </>,
  ),
  taxi: icon(
    <>
      <path d="M4 14.5 6.2 9h11.6L20 14.5" />
      <path d="M3.5 14.5h17V18H3.5zM7 18v2M17 18v2M9 6h6" />
    </>,
  ),
  topup: icon(<path d="M12 19V6M7 11l5-5 5 5M5 19h14" />),
  settle: icon(<path d="M12 3v18M8 7.5h6.2a2.8 2.8 0 0 1 0 5.6H9.2a2.8 2.8 0 0 0 0 5.6H16" />),
  withdraw: icon(<path d="M12 5v14M7 14l5 5 5-5M5 5h14" />),
};

export function Glyph({ kind }: { kind: GlyphKind }) {
  return (
    <span className={`glyph glyph-${kind}`} aria-hidden="true">
      {marks[kind]}
    </span>
  );
}

export function CapMeter({ spent, cap }: { spent: bigint | null; cap: bigint }) {
  const share = spent === null ? 0 : capShare(spent, cap);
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
        <div className="skeleton bar" />
      </section>
    );
  }
  const left = capLeft(spent, cap);
  return (
    <section className="panel cap" data-testid="cap-progress">
      <div className="cap-head">
        <p className="eyebrow">Bus and train today</p>
        <strong>{formatGhs(left)} left</strong>
      </div>
      <div
        className="cap-track"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(share)}
        aria-label="Daily cap used"
      >
        <span style={{ width: `${drawn}%` }} />
      </div>
      <p className="hint">
        {formatGhs(spent)} of {formatGhs(cap)} KGHS used. A taxi is charged in full and does not use this cap.
      </p>
    </section>
  );
}
