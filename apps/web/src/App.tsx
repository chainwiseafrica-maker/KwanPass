import type { ReactNode } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { chromeFor } from "./chrome";
import { ProductChrome, PublicHeader, StaffHeader } from "./nav";
import { ErrorBoundary } from "./ErrorBoundary";
import { CommuterPage } from "./pages/Commuter";
import { DriverEntry } from "./pages/DriverEntry";
import { FaresPage } from "./pages/Fares";
import { LandingPage } from "./pages/Landing";
import { NotFoundPage } from "./pages/NotFound";
import { OnboardingPage } from "./pages/Onboarding";
import { OpsPage } from "./pages/Ops";
import { StaffPage } from "./pages/Staff";
import { ValidatorPage } from "./pages/Validator";
import { TaxiApprovalPage } from "./pages/TaxiApproval";
import { VerifyDriverPage, VerifyLimitPage, VerifyRiderPage } from "./pages/Verify";
import { WalletPage } from "./pages/Wallet";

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
          <div className={[
            "shell-body",
            pathname === "/" ? "shell-body-home" : "",
            pathname === "/start" ? "shell-body-start" : "",
          ].filter(Boolean).join(" ")}>
            <div className={[
              "site",
              pathname === "/" ? "site-home" : "",
              pathname === "/start" ? "site-start" : "",
            ].filter(Boolean).join(" ")}>
              {pathname === "/staff" ? <StaffHeader /> : <PublicHeader />}
              <div key={pathname} className="page">{children}</div>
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
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/fares" element={<FaresPage />} />
            <Route path="/start" element={<OnboardingPage />} />
            <Route path="/staff" element={<StaffPage />} />
            <Route path="/card" element={<CommuterPage />} />
            <Route path="/card/taxi" element={<TaxiApprovalPage />} />
            <Route path="/card/trips" element={<CommuterPage />} />
            <Route path="/commuter" element={<Navigate to="/card" replace />} />
            <Route path="/wallet" element={<WalletPage />} />
            <Route path="/verify/rider" element={<VerifyRiderPage />} />
            <Route path="/verify/rider/limit" element={<VerifyLimitPage />} />
            <Route path="/verify/driver" element={<VerifyDriverPage />} />
            <Route path="/validator" element={<ValidatorPage />} />
            <Route path="/validator/setup" element={<ValidatorPage />} />
            <Route path="/driver" element={<DriverEntry />} />
            <Route path="/driver/meter" element={<DriverEntry />} />
            <Route path="/driver/payout" element={<DriverEntry />} />
            <Route path="/staff/drive" element={<Navigate to="/driver/meter" replace />} />
            <Route path="/ops" element={<OpsPage />} />
            <Route path="/ops/settlement" element={<OpsPage />} />
            <Route path="/ops/cards" element={<OpsPage />} />
            <Route path="/ops/system" element={<OpsPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
      </ErrorBoundary>
    </Frame>
  );
}
