import { Route, Routes } from "react-router-dom";

import { AppShell } from "./components/AppShell";
import DiscoverPage from "./pages/DiscoverPage";
import DropDetailPage from "./pages/DropDetailPage";
import DropsPage from "./pages/DropsPage";
import HomePage from "./pages/HomePage";
import MyMessPage from "./pages/MyMessPage";
import OnboardingPage from "./pages/OnboardingPage";
import OpsPage from "./pages/OpsPage";
import PlanBuilderPage from "./pages/PlanBuilderPage";
import ProviderDetailPage from "./pages/ProviderDetailPage";
import {
  FitFuelPage,
  MorePage,
  NotFoundPage,
  ReviewComposerPage,
} from "./pages/Stubs";
import StyleguidePage from "./pages/StyleguidePage";

/**
 * Route table for every page in the DESIGN_SYSTEM.md inventory. Onboarding,
 * Home, Discover, Provider detail, Virtual Mess, Campus Drops and the Ops drop
 * controls are live from Phase 5; the remaining screens get their real content
 * in later phases.
 */
export default function App() {
  return (
    <Routes>
      <Route element={<AppShell hideNavigation />}>
        <Route path="/onboarding" element={<OnboardingPage />} />
      </Route>
      <Route element={<AppShell />}>
        <Route path="/" element={<HomePage />} />
        <Route path="/discover" element={<DiscoverPage />} />
        <Route path="/providers/:providerId" element={<ProviderDetailPage />} />
        <Route path="/mess/plan" element={<PlanBuilderPage />} />
        <Route path="/mess" element={<MyMessPage />} />
        <Route path="/drops" element={<DropsPage />} />
        <Route path="/drops/:dropId" element={<DropDetailPage />} />
        <Route path="/reviews/new" element={<ReviewComposerPage />} />
        <Route path="/fitfuel" element={<FitFuelPage />} />
        <Route path="/ops" element={<OpsPage />} />
        <Route path="/more" element={<MorePage />} />
        <Route path="/styleguide" element={<StyleguidePage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
