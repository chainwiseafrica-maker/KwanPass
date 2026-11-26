import { Route, Routes, useLocation } from "react-router-dom";
import { CommuterPage } from "./pages/Commuter";
import { DemoControl } from "./pages/DemoControl";
import { DriverPage } from "./pages/Driver";
import { LandingPage } from "./pages/Landing";
import { OpsPage } from "./pages/Ops";
import { ValidatorPage } from "./pages/Validator";

export function App() {
  const { pathname } = useLocation();
  const wide = pathname.startsWith("/ops");
  const desk = pathname === "/" || wide;
  const handheld = pathname === "/commuter" || pathname === "/validator" || pathname === "/driver";
  const frame = ["app", desk ? "desk" : "", wide ? "wide" : "", handheld ? "handheld" : ""].filter(Boolean).join(" ");
  return (
    <div className={frame}>
      <div className="kente" />
      <p className="testnet-flag" role="status">Stellar Testnet · demo KGHS is not real money</p>
      <div key={pathname} className="page">
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/commuter" element={<CommuterPage />} />
          <Route path="/validator" element={<ValidatorPage />} />
          <Route path="/driver" element={<DriverPage />} />
          <Route path="/ops" element={<OpsPage />} />
        </Routes>
      </div>
      <DemoControl />
    </div>
  );
}
