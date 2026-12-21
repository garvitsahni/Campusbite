import { Route, Routes } from "react-router-dom";

import { AppShell } from "./components/AppShell";
import CartPage from "./pages/CartPage";
import DiscoverPage from "./pages/DiscoverPage";
import DropDetailPage from "./pages/DropDetailPage";
import StartDropPage from "./pages/StartDropPage";
import DropsPage from "./pages/DropsPage";
import FitFuelPage from "./pages/FitFuelPage";
import HomePage from "./pages/HomePage";
import LandingPage from "./pages/LandingPage";
import MyMessPage from "./pages/MyMessPage";
import OnboardingPage from "./pages/OnboardingPage";
import OpsPage from "./pages/OpsPage";
import OrdersPage from "./pages/OrdersPage";
import PlanBuilderPage from "./pages/PlanBuilderPage";
import ProviderDetailPage from "./pages/ProviderDetailPage";
import ReviewComposerPage from "./pages/ReviewComposerPage";
import { MorePage, NotFoundPage } from "./pages/Stubs";
import StyleguidePage from "./pages/StyleguidePage";

/**
 * Route table for every page in the DESIGN_SYSTEM.md inventory. Onboarding,
 * Home, Discover, Provider detail with reviews, Virtual Mess, Campus Drops,
 * Food Pulse, FitFuel, the AI features and the Ops dashboard with drop
 * controls are all live.
 */
export default function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route element={<AppShell hideNavigation />}>
        <Route path="/onboarding" element={<OnboardingPage />} />
      </Route>
      <Route element={<AppShell />}>
        <Route path="/home" element={<HomePage />} />
        <Route path="/discover" element={<DiscoverPage />} />
        <Route path="/providers/:providerId" element={<ProviderDetailPage />} />
        <Route path="/cart" element={<CartPage />} />
        <Route path="/orders" element={<OrdersPage />} />
        <Route path="/mess/plan" element={<PlanBuilderPage />} />
        <Route path="/mess" element={<MyMessPage />} />
        <Route path="/drops" element={<DropsPage />} />
        <Route path="/drops/new" element={<StartDropPage />} />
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
