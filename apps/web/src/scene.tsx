import { useEffect, useRef, useState } from "react";
import { motion, useSpring } from "framer-motion";

const BUS = "M70 310 C 140 300 180 230 230 200 S 330 175 390 210";
const TRAIN = "M90 250 L 230 190 L 520 108";
const TAXI = "M120 130 C 200 90 300 150 390 145 S 470 170 540 188";
const SPUR = "M160 330 C 220 300 300 280 390 250";

const STOPS = [
  { name: "Kaneshie", x: 108, y: 286, dy: -16 },
  { name: "Circle", x: 230, y: 190, dy: 26 },
  { name: "Ridge", x: 390, y: 210, dy: 26 },
  { name: "Airport", x: 530, y: 112, dy: 26 },
] as const;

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

function HeroBus() {
  return (
    <g className="hero-ride bus">
      <rect x="-28" y="-14" width="56" height="26" rx="6" />
      <rect x="-22" y="-10" width="12" height="9" rx="1.5" className="pane" />
      <rect x="-6" y="-10" width="12" height="9" rx="1.5" className="pane" />
      <rect x="10" y="-10" width="12" height="9" rx="1.5" className="pane" />
      <circle cx="-16" cy="13" r="4" className="wheel" />
      <circle cx="16" cy="13" r="4" className="wheel" />
    </g>
  );
}

function HeroTrain() {
  return (
    <g className="hero-ride train">
      <rect x="-32" y="-13" width="64" height="24" rx="8" />
      <rect x="-26" y="-8" width="10" height="10" rx="1.5" className="pane" />
      <rect x="-12" y="-8" width="10" height="10" rx="1.5" className="pane" />
      <rect x="2" y="-8" width="10" height="10" rx="1.5" className="pane" />
      <rect x="16" y="-8" width="10" height="10" rx="1.5" className="pane" />
      <path d="M-32 4 H32" className="belt" />
    </g>
  );
}

function HeroTaxi() {
  return (
    <g className="hero-ride taxi">
      <rect x="-8" y="-22" width="16" height="7" rx="1.5" className="sign" />
      <path d="M-22 -4 L-14 -14 H14 L22 -4 V8 H-22 Z" />
      <path d="M-22 2 H22" className="belt" />
      <rect x="-10" y="-12" width="8" height="6" className="pane" />
      <rect x="2" y="-12" width="8" height="6" className="pane" />
      <circle cx="-12" cy="9" r="3.5" className="wheel" />
      <circle cx="12" cy="9" r="3.5" className="wheel" />
    </g>
  );
}

function Rider({ kind, path, still, at }: { kind: "bus" | "train" | "taxi"; path: string; still: boolean; at: string }) {
  const body = kind === "train" ? <HeroTrain /> : kind === "taxi" ? <HeroTaxi /> : <HeroBus />;
  if (still) {
    return <g transform={`translate(${at}) scale(1.15)`}>{body}</g>;
  }
  return (
    <g>
      <g transform="scale(1.35)">{body}</g>
      <animateMotion dur={kind === "taxi" ? "9s" : kind === "train" ? "12s" : "10s"} repeatCount="indefinite" rotate="auto" path={path} />
    </g>
  );
}

export function RouteScene() {
  const clip = useRef<HTMLDivElement>(null);
  const [still, setStill] = useState(false);
  const rotateX = useSpring(6, { stiffness: 90, damping: 16, mass: 0.7 });
  const rotateY = useSpring(-8, { stiffness: 90, damping: 16, mass: 0.7 });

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
      rotateY.set(px * 10);
      rotateX.set(6 + py * 6);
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
      <motion.div className="float-pass" style={{ rotateX, rotateY }}>
        <span>KwanPass</span>
        <strong>KGHS</strong>
        <p>One card across the Aayalolo bus, the train, and the taxi.</p>
      </motion.div>
      <div className="iso-ground">
        <svg className="iso-map" viewBox="0 0 640 400">
          <rect className="iso-block" x="24" y="40" width="54" height="36" />
          <rect className="iso-block" x="150" y="48" width="42" height="48" />
          <rect className="iso-block" x="300" y="36" width="70" height="32" />
          <rect className="iso-block" x="470" y="28" width="48" height="40" />
          <rect className="iso-block" x="40" y="200" width="36" height="44" />
          <rect className="iso-block" x="300" y="280" width="64" height="34" />
          <rect className="iso-block" x="500" y="250" width="52" height="40" />
          <rect className="iso-block" x="180" y="300" width="46" height="28" />
          <path className="iso-road spur flow" d={SPUR} />
          <path className="iso-road flow" d={BUS} />
          <path className="iso-road train flow" d={TRAIN} />
          <path className="iso-road taxi flow" d={TAXI} />
          {STOPS.map((stop) => (
            <g key={stop.name} className="iso-stop">
              <circle cx={stop.x} cy={stop.y} r="7" />
              <text x={stop.x} y={stop.y + stop.dy}>{stop.name}</text>
            </g>
          ))}
          <Rider kind="bus" path={BUS} still={still} at="90 300" />
          <Rider kind="train" path={TRAIN} still={still} at="230 190" />
          <Rider kind="taxi" path={TAXI} still={still} at="530 112" />
        </svg>
      </div>
      <div className="iso-key">
        <span><i className="swatch bus" /> Aayalolo</span>
        <span><i className="swatch train" /> Train</span>
        <span><i className="swatch taxi" /> Taxi</span>
      </div>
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
