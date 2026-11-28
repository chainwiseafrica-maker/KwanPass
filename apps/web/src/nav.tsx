import { ChartNoAxesColumn, CarTaxiFront, CreditCard, ScanLine, type LucideIcon } from "lucide-react";
import { NavLink } from "react-router-dom";

const tabs: ReadonlyArray<readonly [string, string, LucideIcon]> = [
  ["/commuter", "Ride", CreditCard],
  ["/validator", "Validate", ScanLine],
  ["/driver", "Drive", CarTaxiFront],
  ["/ops", "Operate", ChartNoAxesColumn],
];

export function TabBar() {
  return (
    <nav className="tabbar" aria-label="Primary">
      {tabs.map(([to, label, Icon]) => (
        <NavLink key={to} to={to}>
          <Icon size={22} strokeWidth={1.9} aria-hidden="true" />
          <span>{label}</span>
        </NavLink>
      ))}
    </nav>
  );
}
