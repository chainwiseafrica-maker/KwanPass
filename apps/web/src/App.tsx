import { Route, Routes } from "react-router-dom";
import { CommuterPage } from "./pages/Commuter";
import { DriverPage } from "./pages/Driver";
import { LandingPage } from "./pages/Landing";
import { ValidatorPage } from "./pages/Validator";

export function App() {
  return (
    <div className="app">
      <div className="kente" />
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/commuter" element={<CommuterPage />} />
        <Route path="/validator" element={<ValidatorPage />} />
        <Route path="/driver" element={<DriverPage />} />
      </Routes>
    </div>
  );
}
