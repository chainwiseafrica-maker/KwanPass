import { useEffect, useRef, useState, type RefObject } from "react";
import { formatHero } from "./display";

function reducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Ease a stroop balance from the previous figure to the next.
 *  The first value paints immediately. Animating 0 → the ledger balance on mount
 *  made /commuter flash a mid-animation amount (e.g. 4.07 of 20.00) after onboarding. */
export function CountUp({ value }: { value: bigint }) {
  const [shown, setShown] = useState(value);
  const [glow, setGlow] = useState(false);
  const fromRef = useRef(value);
  const skipInitial = useRef(true);

  useEffect(() => {
    if (skipInitial.current) {
      skipInitial.current = false;
      fromRef.current = value;
      setShown(value);
      return;
    }
    setGlow(true);
    const timer = window.setTimeout(() => setGlow(false), 800);
    const from = fromRef.current;
    if (reducedMotion()) {
      fromRef.current = value;
      setShown(value);
      return () => window.clearTimeout(timer);
    }
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / 780);
      const eased = 1 - (1 - t) ** 3;
      const delta = Number(value - from);
      const next = t === 1 ? value : from + BigInt(Math.round(delta * eased));
      fromRef.current = next;
      setShown(next);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
    };
  }, [value]);

  return <span className={glow ? "balance-glow" : undefined} data-value={formatHero(value)}>{formatHero(shown)}</span>;
}

/** Pointer tilt, with a light device tilt on phones that already expose orientation. */
export function useTilt(): RefObject<HTMLDivElement | null> {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || reducedMotion()) return;
    const fine = window.matchMedia("(pointer: fine)").matches;

    const set = (rx: number, ry: number, mx = 50, my = 30) => {
      el.style.setProperty("--rx", `${rx.toFixed(2)}deg`);
      el.style.setProperty("--ry", `${ry.toFixed(2)}deg`);
      el.style.setProperty("--mx", `${mx.toFixed(1)}%`);
      el.style.setProperty("--my", `${my.toFixed(1)}%`);
    };
    const onMove = (event: PointerEvent) => {
      const box = el.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) return;
      const px = (event.clientX - box.left) / box.width;
      const py = (event.clientY - box.top) / box.height;
      set((0.5 - py) * 6, (px - 0.5) * 8, px * 100, py * 100);
    };
    const reset = () => set(0, 0);
    const onOrient = (event: DeviceOrientationEvent) => {
      if (fine) return;
      const yaw = Math.max(-18, Math.min(18, event.gamma ?? 0));
      const pitch = Math.max(-18, Math.min(18, (event.beta ?? 40) - 40));
      set(pitch / 6, yaw / 5);
    };

    if (fine) {
      el.addEventListener("pointermove", onMove);
      el.addEventListener("pointerleave", reset);
    } else {
      window.addEventListener("deviceorientation", onOrient);
    }
    return () => {
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", reset);
      window.removeEventListener("deviceorientation", onOrient);
    };
  }, []);

  return ref;
}
