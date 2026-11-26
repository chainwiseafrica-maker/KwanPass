import { Route, Routes, useLocation } from "react-router-dom";
import { CommuterPage } from "./pages/Commuter";
import { DemoControl } from "./pages/DemoControl";
import { DriverPage } from "./pages/Driver";
import { LandingPage } from "./pages/Landing";
import { OpsPage } from "./pages/Ops";
import { ValidatorPage } from "./pages/Validator";

export function App() {
  const location = useLocation();
  const wide = location.pathname.startsWith("/ops");
  return (
    <div className={wide ? "app wide" : "app"}>
      <div className="kente" />
      <p className="testnet-flag" role="status">Stellar Testnet · demo KGHS is not real money</p>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/commuter" element={<CommuterPage />} />
        <Route path="/validator" element={<ValidatorPage />} />
        <Route path="/driver" element={<DriverPage />} />
        <Route path="/ops" element={<OpsPage />} />
      </Routes>
      <DemoControl />
    </div>
  );
}
