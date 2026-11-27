import { lazy, Suspense } from "react";
import { Route, Routes, useLocation } from "react-router-dom";
import { FreshCardBanner } from "./fresh-card-banner";
import { TabBar } from "./nav";
import { LandingPage } from "./pages/Landing";
import { NotFoundPage } from "./pages/NotFound";

const DemoControl = lazy(() => import("./pages/DemoControl").then((mod) => ({ default: mod.DemoControl })));

const CommuterPage = lazy(() => import("./pages/Commuter").then((mod) => ({ default: mod.CommuterPage })));
const DriverPage = lazy(() => import("./pages/Driver").then((mod) => ({ default: mod.DriverPage })));
const OpsPage = lazy(() => import("./pages/Ops").then((mod) => ({ default: mod.OpsPage })));
const ValidatorPage = lazy(() => import("./pages/Validator").then((mod) => ({ default: mod.ValidatorPage })));

export function App() {
  const { pathname } = useLocation();
  const wide = pathname.startsWith("/ops");
  const desk = pathname === "/" || wide;
  const handheld = pathname === "/commuter" || pathname === "/validator" || pathname === "/driver";
  const frame = ["app", desk ? "desk" : "", wide ? "wide" : "", handheld ? "handheld" : ""].filter(Boolean).join(" ");
  return (
    <div className={frame}>
      <a className="skip" href="#content">Skip to content</a>
      <div className="kente" />
      <div className="mast">
        <p className="testnet-flag" role="status">Stellar Testnet · sandbox KGHS is not real money</p>
        <FreshCardBanner />
        <Suspense fallback={null}>
          <DemoControl />
        </Suspense>
      </div>
      <TabBar />
      <div key={pathname} className="page">
        <Suspense fallback={<div className="panel skeleton-block" aria-busy="true" aria-label="Loading" />}>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/commuter" element={<CommuterPage />} />
            <Route path="/validator" element={<ValidatorPage />} />
            <Route path="/driver" element={<DriverPage />} />
            <Route path="/ops" element={<OpsPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </Suspense>
      </div>
    </div>
  );
}
