import { useEffect, useRef, useState } from "react";
import { motion, useSpring } from "framer-motion";

const BUS = "M70 340 C 180 340 210 230 340 230 S 500 230 680 150";
const TRAIN = "M40 280 L 740 90";
const TAXI = "M90 150 C 220 80 300 210 480 190 S 680 120 760 170";

function BusBody() {
  return (
    <g className="vehicle bus">
      <rect x="-16" y="-12" width="32" height="18" rx="4" />
      <rect x="-12" y="-9" width="8" height="6" rx="1" fill="#f6f1e4" stroke="none" />
      <rect x="-1" y="-9" width="8" height="6" rx="1" fill="#f6f1e4" stroke="none" />
      <circle cx="-8" cy="7" r="2.2" fill="#06130d" stroke="none" />
      <circle cx="8" cy="7" r="2.2" fill="#06130d" stroke="none" />
    </g>
  );
}

function TrainBody() {
  return (
    <g className="vehicle train">
      <rect x="-18" y="-11" width="36" height="16" rx="5" />
      <rect x="-14" y="-8" width="7" height="6" fill="#f6f1e4" stroke="none" />
      <rect x="-4" y="-8" width="7" height="6" fill="#f6f1e4" stroke="none" />
      <rect x="6" y="-8" width="7" height="6" fill="#f6f1e4" stroke="none" />
    </g>
  );
}

function TaxiBody() {
  return (
    <g className="vehicle taxi">
      <rect x="-4" y="-14" width="8" height="4" rx="1" fill="#f0d48a" stroke="none" />
      <path d="M-14 -2 L-8 -10 H8 L14 -2 V6 H-14 Z" />
      <circle cx="-7" cy="7" r="2.2" fill="#06130d" stroke="none" />
      <circle cx="7" cy="7" r="2.2" fill="#06130d" stroke="none" />
    </g>
  );
}

function Rider({ kind, path, still }: { kind: "bus" | "train" | "taxi"; path: string; still: boolean }) {
  const body = kind === "train" ? <TrainBody /> : kind === "taxi" ? <TaxiBody /> : <BusBody />;
  if (still) {
    return <g transform="translate(360 210)">{body}</g>;
  }
  return (
    <g>
      {body}
      <animateMotion dur={kind === "taxi" ? "8s" : kind === "train" ? "11s" : "9s"} repeatCount="indefinite" rotate="auto" path={path} />
    </g>
  );
}

export function RouteScene() {
  const clip = useRef<HTMLDivElement>(null);
  const [still, setStill] = useState(false);
  const rotateX = useSpring(10, { stiffness: 90, damping: 16, mass: 0.7 });
  const rotateY = useSpring(-16, { stiffness: 90, damping: 16, mass: 0.7 });

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setStill(reduce);
    const el = clip.current;
    if (!el || reduce) return;
    const onMove = (event: PointerEvent) => {
      const box = el.getBoundingClientRect();
      if (box.width === 0) return;
      const px = (event.clientX - box.left) / box.width - 0.5;
      const py = (event.clientY - box.top) / box.height - 0.5;
      el.style.setProperty("--px", px.toFixed(3));
      el.style.setProperty("--py", py.toFixed(3));
      rotateY.set(px * 22);
      rotateX.set(10 + py * 12);
    };
    const onScroll = () => {
      const box = el.getBoundingClientRect();
      const shift = Math.max(-1, Math.min(1, (180 - box.top) / 700));
      el.style.setProperty("--scroll", shift.toFixed(3));
    };
    el.addEventListener("pointermove", onMove);
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => {
      el.removeEventListener("pointermove", onMove);
      window.removeEventListener("scroll", onScroll);
    };
  }, [rotateX, rotateY]);

  return (
    <div className={`iso-clip${still ? " is-still" : ""}`} ref={clip} aria-hidden="true">
      <div className="iso-ground">
        <svg className="iso-map" viewBox="0 0 800 460">
          <rect className="iso-block" x="90" y="250" width="70" height="46" />
          <rect className="iso-block" x="220" y="180" width="90" height="40" />
          <rect className="iso-block" x="420" y="150" width="60" height="54" />
          <rect className="iso-block" x="560" y="210" width="80" height="36" />
          <path className="iso-road flow" d={BUS} />
          <path className="iso-road train flow" d={TRAIN} />
          <path className="iso-road taxi flow" d={TAXI} />
          <Rider kind="bus" path={BUS} still={still} />
          <Rider kind="train" path={TRAIN} still={still} />
          <Rider kind="taxi" path={TAXI} still={still} />
        </svg>
      </div>
      <motion.div className="float-pass" style={{ rotateX, rotateY, x: "-50%" }}>
        <span>KwanPass</span>
        <strong>KGHS</strong>
        <p>One card across the Aayalolo bus, the train, and the taxi.</p>
      </motion.div>
    </div>
  );
}

export function ModeRibbon({ kind }: { kind: "bus" | "train" | "taxi" }) {
  return (
    <svg className={`ribbon ribbon-${kind}`} viewBox="0 0 360 64" aria-hidden="true">
      <path className="scene-rail ribbon-rail" d="M16 40 H344" />
      <circle className="scene-stop" cx="28" cy="40" r="5" />
      <circle className="scene-stop" cx="130" cy="40" r="5" />
      <circle className="scene-stop" cx="230" cy="40" r="5" />
      <circle className="scene-stop" cx="332" cy="40" r="5" />
      <g>
        {kind === "train" ? <TrainBody /> : kind === "taxi" ? <TaxiBody /> : <BusBody />}
        <animateMotion dur="6.5s" repeatCount="indefinite" rotate="auto" path="M16 40 H344" />
      </g>
    </svg>
  );
}
