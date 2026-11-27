function Bus() {
  return (
    <svg viewBox="0 0 320 96" role="img" aria-label="Aayalolo bus">
      <rect x="24" y="28" width="248" height="44" rx="12" fill="#178a52" stroke="#f3d48a" strokeWidth="2" />
      <rect x="40" y="36" width="26" height="16" rx="3" fill="#e7fff3" />
      <rect x="72" y="36" width="26" height="16" rx="3" fill="#e7fff3" />
      <rect x="104" y="36" width="26" height="16" rx="3" fill="#e7fff3" />
      <rect x="136" y="36" width="26" height="16" rx="3" fill="#e7fff3" />
      <rect x="176" y="34" width="18" height="28" rx="2" fill="#0b3d28" />
      <rect x="248" y="38" width="16" height="10" rx="2" fill="#f3d48a" />
      <circle cx="78" cy="74" r="12" fill="#07140e" stroke="#f3d48a" strokeWidth="2.5" />
      <circle cx="232" cy="74" r="12" fill="#07140e" stroke="#f3d48a" strokeWidth="2.5" />
      <circle cx="78" cy="74" r="4" fill="#f3d48a" />
      <circle cx="232" cy="74" r="4" fill="#f3d48a" />
    </svg>
  );
}

function Train() {
  return (
    <svg viewBox="0 0 320 96" role="img" aria-label="Passenger train">
      <path d="M36 58 V40 h150 a22 22 0 0 1 22 22 v10 H36 Z" fill="#123d2a" stroke="#f3d48a" strokeWidth="2" />
      <path d="M208 40 h40 a28 28 0 0 1 28 28 v4 H208 Z" fill="#1f9d62" stroke="#f3d48a" strokeWidth="2" />
      <rect x="52" y="46" width="22" height="14" rx="3" fill="#e7fff3" />
      <rect x="80" y="46" width="22" height="14" rx="3" fill="#e7fff3" />
      <rect x="108" y="46" width="22" height="14" rx="3" fill="#e7fff3" />
      <rect x="136" y="46" width="22" height="14" rx="3" fill="#e7fff3" />
      <rect x="220" y="48" width="28" height="14" rx="4" fill="#e7fff3" />
      <path d="M36 62 H276" stroke="#f3d48a" strokeWidth="3" />
      <circle cx="86" cy="74" r="11" fill="#07140e" stroke="#f3d48a" strokeWidth="2.5" />
      <circle cx="168" cy="74" r="11" fill="#07140e" stroke="#f3d48a" strokeWidth="2.5" />
      <circle cx="248" cy="74" r="11" fill="#07140e" stroke="#f3d48a" strokeWidth="2.5" />
    </svg>
  );
}

function Taxi() {
  return (
    <svg viewBox="0 0 320 96" role="img" aria-label="Metered taxi">
      <rect x="132" y="22" width="36" height="10" rx="2" fill="#f3d48a" stroke="#1f9d62" strokeWidth="1.5" />
      <path d="M48 62 h40 l22-20 h92 l24 20 h46 v16 H48 Z" fill="#f3d48a" stroke="#1f9d62" strokeWidth="2" />
      <path d="M112 42 h70 l16 18 H100 Z" fill="#123d2a" />
      <circle cx="96" cy="78" r="12" fill="#07140e" stroke="#f3d48a" strokeWidth="2.5" />
      <circle cx="228" cy="78" r="12" fill="#07140e" stroke="#f3d48a" strokeWidth="2.5" />
      <circle cx="96" cy="78" r="4" fill="#f3d48a" />
      <circle cx="228" cy="78" r="4" fill="#f3d48a" />
    </svg>
  );
}

const modes = [
  { kind: "bus", label: "Bus", fare: "5 KGHS", art: <Bus /> },
  { kind: "train", label: "Train", fare: "8 KGHS", art: <Train /> },
  { kind: "taxi", label: "Taxi", fare: "Metered", art: <Taxi /> },
] as const;

export function TransitCollage() {
  return (
    <div className="fare-stage" aria-label="Bus, train, and taxi on one card">
      <div className="fare-pass">
        <span className="fare-pass-top">
          <span>KwanPass</span>
          <span className="chip" aria-hidden="true" />
        </span>
        <p>One card</p>
        <strong>KGHS</strong>
        <span className="kente-mini" aria-hidden="true" />
      </div>
      <ul className="fare-modes">
        {modes.map((mode) => (
          <li key={mode.kind} className={`fare-mode fare-mode-${mode.kind}`}>
            {mode.art}
            <span>{mode.label}</span>
            <strong>{mode.fare}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}
