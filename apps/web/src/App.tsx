import { lazy, Suspense, type ReactNode } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { chromeFor } from "./chrome";
import { ProductChrome, PublicFooter, PublicHeader } from "./nav";
import { FaresPage } from "./pages/Fares";
import { LandingPage } from "./pages/Landing";
import { NotFoundPage } from "./pages/NotFound";
import { StaffPage } from "./pages/Staff";
import { ErrorBoundary } from "./ErrorBoundary";

const CommuterPage = lazy(() => import("./pages/Commuter").then((mod) => ({ default: mod.CommuterPage })));
const DriverPage = lazy(() => import("./pages/Driver").then((mod) => ({ default: mod.DriverPage })));
const OpsPage = lazy(() => import("./pages/Ops").then((mod) => ({ default: mod.OpsPage })));
const WalletPage = lazy(() => import("./pages/Wallet").then((mod) => ({ default: mod.WalletPage })));
const OnboardingPage = lazy(() => import("./pages/Onboarding").then((mod) => ({ default: mod.OnboardingPage })));
const ValidatorPage = lazy(() => import("./pages/Validator").then((mod) => ({ default: mod.ValidatorPage })));

function Frame({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const kind = chromeFor(pathname);
  const marketing = kind === "public";
  return (
    <div className={["app", marketing ? "marketing" : "product", `chrome-${kind}`].join(" ")}>
      <a className="skip" href="#content">Skip to content</a>
      <div className="kente" aria-hidden="true" />
      <div className="shell">
        {marketing ? (
          <div className="shell-body">
            <div className="site">
              <PublicHeader />
              <div key={pathname} className="page">{children}</div>
              <PublicFooter />
            </div>
          </div>
        ) : (
          <>
            <div className="shell-body">
              <div key={pathname} className="page">{children}</div>
            </div>
            <ProductChrome kind={kind} />
          </>
        )}
      </div>
    </div>
  );
}

export function App() {
  return (
    <Frame>
      <ErrorBoundary>
        <Suspense fallback={<div className="panel skeleton-block" role="status" aria-live="polite" aria-busy="true">Loading</div>}>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/fares" element={<FaresPage />} />
            <Route path="/start" element={<OnboardingPage />} />
            <Route path="/staff" element={<StaffPage />} />
            <Route path="/card" element={<CommuterPage />} />
            <Route path="/card/trips" element={<CommuterPage />} />
            <Route path="/commuter" element={<Navigate to="/card" replace />} />
            <Route path="/wallet" element={<WalletPage />} />
            <Route path="/validator" element={<ValidatorPage />} />
            <Route path="/validator/setup" element={<ValidatorPage />} />
            <Route path="/driver" element={<DriverPage />} />
            <Route path="/driver/payout" element={<DriverPage />} />
            <Route path="/ops" element={<OpsPage />} />
            <Route path="/ops/settlement" element={<OpsPage />} />
            <Route path="/ops/cards" element={<OpsPage />} />
            <Route path="/ops/system" element={<OpsPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </Suspense>
      </ErrorBoundary>
    </Frame>
  );
}
