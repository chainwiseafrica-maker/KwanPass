const LINE = "M28 168 C 90 168, 96 48, 168 48 S 250 48, 252 112 S 254 176, 392 132";

function BusBody() {
  return (
    <g className="vehicle bus">
      <rect x="-16" y="-12" width="32" height="18" rx="4" />
      <rect x="-12" y="-9" width="8" height="6" rx="1" fill="#f6f1e4" stroke="none" />
      <rect x="-1" y="-9" width="8" height="6" rx="1" fill="#f6f1e4" stroke="none" />
      <circle cx="-8" cy="7" r="2.2" fill="#12241c" stroke="none" />
      <circle cx="8" cy="7" r="2.2" fill="#12241c" stroke="none" />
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
      <rect x="-4" y="-14" width="8" height="4" rx="1" fill="#e0b15a" stroke="none" />
      <path d="M-14 -2 L-8 -10 H8 L14 -2 V6 H-14 Z" />
      <circle cx="-7" cy="7" r="2.2" fill="#12241c" stroke="none" />
      <circle cx="7" cy="7" r="2.2" fill="#12241c" stroke="none" />
    </g>
  );
}

function Mover({ kind }: { kind: "bus" | "train" | "taxi" }) {
  const body = kind === "train" ? <TrainBody /> : kind === "taxi" ? <TaxiBody /> : <BusBody />;
  return (
    <g>
      {body}
      <animateMotion dur={kind === "taxi" ? "7s" : "9s"} repeatCount="indefinite" rotate="auto" path={LINE} />
    </g>
  );
}

export function RouteScene() {
  return (
    <div className="scene-clip">
      <div className="scene" aria-hidden="true">
        <svg className="scene-map" viewBox="0 0 420 220">
          <path className="scene-glow" d={LINE} />
          <path className="scene-rail" d={LINE} />
          {[
            [48, 158, "Kaneshie"],
            [168, 48, "Circle"],
            [252, 112, "Ridge"],
            [372, 138, "Airport"],
          ].map(([x, y, name]) => (
            <g key={String(name)} className="scene-stop">
              <circle cx={Number(x)} cy={Number(y)} r="6" />
              <text x={Number(x)} y={Number(y) + 20} textAnchor="middle">{name}</text>
            </g>
          ))}
          <Mover kind="bus" />
        </svg>
        <div className="float bus-card"><svg viewBox="-20 -16 40 32"><BusBody /></svg><span>Aayalolo</span></div>
        <div className="float train-card"><svg viewBox="-22 -16 44 32"><TrainBody /></svg><span>Train</span></div>
        <div className="float taxi-card"><svg viewBox="-18 -18 36 32"><TaxiBody /></svg><span>Taxi</span></div>
        <div className="scene-cap">
          <p>Today&apos;s cap</p>
          <strong>20.00</strong>
          <span>KGHS for bus and train. A taxi is charged in full, outside the cap.</span>
        </div>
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
