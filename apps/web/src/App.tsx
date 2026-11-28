import { lazy, Suspense } from "react";
import { Link, Route, Routes, useLocation } from "react-router-dom";
import { TabBar } from "./nav";
import { LandingPage } from "./pages/Landing";
import { NotFoundPage } from "./pages/NotFound";
import { ErrorBoundary } from "./ErrorBoundary";

const DemoControl = lazy(() => import("./pages/DemoControl").then((mod) => ({ default: mod.DemoControl })));

const CommuterPage = lazy(() => import("./pages/Commuter").then((mod) => ({ default: mod.CommuterPage })));
const DriverPage = lazy(() => import("./pages/Driver").then((mod) => ({ default: mod.DriverPage })));
const OpsPage = lazy(() => import("./pages/Ops").then((mod) => ({ default: mod.OpsPage })));
const WalletPage = lazy(() => import("./pages/Wallet").then((mod) => ({ default: mod.WalletPage })));
const OnboardingPage = lazy(() => import("./pages/Onboarding").then((mod) => ({ default: mod.OnboardingPage })));
const ValidatorPage = lazy(() => import("./pages/Validator").then((mod) => ({ default: mod.ValidatorPage })));

function Mark() {
  return (
    <Link className="brand" to="/">
      <span className="mark" aria-hidden="true">K</span>
      <span className="brand-name">
        <strong>KwanPass</strong>
        <span>Accra</span>
      </span>
    </Link>
  );
}

export function App() {
  const { pathname } = useLocation();
  const marketing = pathname === "/";
  const frame = ["app", marketing ? "marketing" : "product"].join(" ");
  return (
    <div className={frame}>
      <a className="skip" href="#content">Skip to content</a>
      <div className="kente" aria-hidden="true" />
      <div className="shell">
        {marketing ? null : (
          <aside className="sidenav">
            <div className="sidenav-stick">
              <Mark />
              <p className="sidenav-label">Menu</p>
              <TabBar />
              <p className="testnet-flag">Running on Stellar Testnet</p>
            </div>
          </aside>
        )}
        <div className="shell-body">
          {marketing ? null : (
            <header className="mobile-bar">
              <Mark />
              <p className="testnet-flag">Running on Stellar Testnet</p>
            </header>
          )}
          <div className="mast">
            {marketing ? null : (
              <Suspense fallback={null}>
                <DemoControl />
              </Suspense>
            )}
          </div>
          <div key={pathname} className="page">
            <ErrorBoundary>
            <Suspense fallback={<div className="panel skeleton-block" aria-busy="true" aria-label="Loading" />}>
              <Routes>
                <Route path="/" element={<LandingPage />} />
                <Route path="/commuter" element={<CommuterPage />} />
                <Route path="/validator" element={<ValidatorPage />} />
                <Route path="/driver" element={<DriverPage />} />
                <Route path="/ops" element={<OpsPage />} />
                <Route path="/wallet" element={<WalletPage />} />
                <Route path="/start" element={<OnboardingPage />} />
                <Route path="*" element={<NotFoundPage />} />
              </Routes>
            </Suspense>
            </ErrorBoundary>
          </div>
        </div>
      </div>
    </div>
  );
}
