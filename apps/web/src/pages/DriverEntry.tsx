import { useState } from "react";
import { driverDone, loadOnboarding } from "../onboarding";
import { DriverPage } from "./Driver";
import { OnboardingPage } from "./Onboarding";

/** `/driver` starts driver setup until it is finished, then opens the meter. */
export function DriverEntry() {
  const [tick, setTick] = useState(0);
  const done = driverDone(loadOnboarding());
  if (!done) return <OnboardingPage initialRole="driver" onAdvanced={() => setTick(tick + 1)} />;
  return <DriverPage />;
}
