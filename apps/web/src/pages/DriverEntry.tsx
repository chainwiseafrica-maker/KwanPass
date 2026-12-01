import { useEffect, useState } from "react";
import { driverDone, loadOnboarding } from "../onboarding";
import { useClients } from "../useClients";
import { DriverPage } from "./Driver";
import { OnboardingPage } from "./Onboarding";
import { Shell } from "./Shell";

/** `/driver` starts driver setup until it is finished, then opens the meter. */
export function DriverEntry() {
  const { clients } = useClients();
  const [tick, setTick] = useState(0);
  const [wallet, setWallet] = useState<string | null>(null);
  const [probe, setProbe] = useState(Boolean(clients?.config.smartAccount));

  useEffect(() => {
    if (!clients?.config.smartAccount) {
      setProbe(false);
      setWallet(null);
      return;
    }
    let stop = false;
    setProbe(true);
    void import("../passkey")
      .then(({ restorePasskeyWallet }) => restorePasskeyWallet(clients))
      .then((id) => { if (!stop) setWallet(id); })
      .catch(() => { if (!stop) setWallet(null); })
      .finally(() => { if (!stop) setProbe(false); });
    return () => { stop = true; };
  }, [clients, tick]);

  if (probe) {
    return (
      <Shell role="Driver" title="Taxi meter" lede="Checking the passkey on this phone.">
        <p role="status">Opening your passkey…</p>
      </Shell>
    );
  }

  const done = driverDone(loadOnboarding(wallet));
  if (!done) {
    return (
      <OnboardingPage
        initialRole="driver"
        accountWallet={wallet}
        onAdvanced={() => setTick((value) => value + 1)}
      />
    );
  }
  return <DriverPage />;
}
