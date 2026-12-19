import { Route, Routes } from "react-router-dom";

import { AppShell } from "./components/AppShell";
import StyleguidePage from "./pages/StyleguidePage";
import {
  DiscoverPage,
  DropDetailPage,
  DropsPage,
  FitFuelPage,
  HomePage,
  MorePage,
  MyMessPage,
  NotFoundPage,
  OnboardingPage,
  OpsPage,
  PlanBuilderPage,
  ProviderDetailPage,
  ReviewComposerPage,
} from "./pages/Stubs";

/**
 * Route table for every page in the DESIGN_SYSTEM.md inventory. Screens are
 * stubs in Phase 4 and get their real content in Phase 5+.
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
