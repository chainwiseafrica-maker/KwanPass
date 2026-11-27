import type { ReactNode } from "react";
import { NavLink } from "react-router-dom";

const tabs = [
  ["/commuter", "Ride", "card"],
  ["/validator", "Validate", "scan"],
  ["/driver", "Drive", "taxi"],
  ["/ops", "Operate", "chart"],
] as const;

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  );
}

const icons = {
  card: (
    <Icon>
      <rect x="3" y="6" width="18" height="12" rx="2" />
      <path d="M3 10h18" />
    </Icon>
  ),
  scan: (
    <Icon>
      <path d="M7 4H5a1 1 0 0 0-1 1v2M17 4h2a1 1 0 0 1 1 1v2M7 20H5a1 1 0 0 1-1-1v-2M17 20h2a1 1 0 0 0 1-1v-2M8 12h8" />
    </Icon>
  ),
  taxi: (
    <Icon>
      <path d="M4 14.5 6.2 9h11.6L20 14.5" />
      <path d="M3.5 14.5h17V18H3.5zM7 18v2M17 18v2M9 6h6" />
    </Icon>
  ),
  chart: (
    <Icon>
      <path d="M4 19V5M4 19h16" />
      <path d="M8 16v-4M12 16V8M16 16v-6" />
    </Icon>
  ),
};

export function TabBar() {
  return (
    <nav className="tabbar" aria-label="Primary">
      {tabs.map(([to, label, icon]) => (
        <NavLink key={to} to={to}>
          {icons[icon]}
          <span>{label}</span>
        </NavLink>
      ))}
    </nav>
  );
}
