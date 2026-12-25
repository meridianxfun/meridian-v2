import React, { Suspense, lazy } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { WalletProvider } from "./context/WalletContext";
import { LanguageProvider } from "./context/LanguageContext";
import { Layout } from "./components/Layout";
import { HomePage } from "./pages/HomePage";

const TokensPage = lazy(() => import("./pages/TokensPage").then((m) => ({ default: m.TokensPage })));
const TokenDetailPage = lazy(() => import("./pages/TokenDetailPage").then((m) => ({ default: m.TokenDetailPage })));
const CreatePage = lazy(() => import("./pages/CreatePage").then((m) => ({ default: m.CreatePage })));
const SwapPage = lazy(() => import("./pages/SwapPage").then((m) => ({ default: m.SwapPage })));
const DeepXPage = lazy(() => import("./pages/DeepXPage").then((m) => ({ default: m.DeepXPage })));
const ProfilePage = lazy(() => import("./pages/ProfilePage").then((m) => ({ default: m.ProfilePage })));
const DocsPage = lazy(() => import("./pages/DocsPage").then((m) => ({ default: m.DocsPage })));
const StakePage = lazy(() => import("./pages/StakePage").then((m) => ({ default: m.StakePage })));
const BurnPage = lazy(() => import("./pages/BurnPage").then((m) => ({ default: m.BurnPage })));
const LeaderboardPage = lazy(() => import("./pages/LeaderboardPage").then((m) => ({ default: m.LeaderboardPage })));
const PoolsPage = lazy(() => import("./pages/PoolsPage").then((m) => ({ default: m.PoolsPage })));
const ToolsPage = lazy(() => import("./pages/ToolsPage").then((m) => ({ default: m.ToolsPage })));
const AnalyticsPage = lazy(() => import("./pages/AnalyticsPage").then((m) => ({ default: m.AnalyticsPage })));
const FlywheelPage = lazy(() => import("./pages/FlywheelPage").then((m) => ({ default: m.FlywheelPage })));
const PerpsPage = lazy(() => import("./pages/PerpsPage").then((m) => ({ default: m.PerpsPage })));
const TerminalPage = lazy(() => import("./pages/TerminalPage").then((m) => ({ default: m.TerminalPage })));
const PrivacyPage = lazy(() => import("./pages/PrivacyPage").then((m) => ({ default: m.PrivacyPage })));
const SocialClaimsPage = lazy(() => import("./pages/SocialClaimsPage").then((m) => ({ default: m.SocialClaimsPage })));
const BasketsPage = lazy(() => import("./pages/BasketsPage").then((m) => ({ default: m.BasketsPage })));
const WalletPage = lazy(() => import("./pages/WalletPage").then((m) => ({ default: m.WalletPage })));
const MintPage = lazy(() => import("./pages/MintPage").then((m) => ({ default: m.MintPage })));

function PageLoader() {
  return (
    <div className="w-full max-w-5xl mx-auto px-4 py-16 flex items-center justify-center">
      <div className="w-6 h-6 rounded-full border-2 border-[#0B0D12]/20 border-t-[#059669] animate-spin" />
    </div>
  );
}

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (this.state.error) {
      return (
        <div className="min-h-screen bg-[#FAFAF8] text-[#0B0D12] flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-3xl bg-white border border-[#E2E4EA] p-6 text-center space-y-3 shadow-sm">
            <h1 className="font-serif text-2xl">Something went wrong</h1>
            <p className="text-xs text-[#525866] break-words">{this.state.error.message}</p>
            <button
              type="button"
              onClick={() => {
                this.setState({ error: null });
                window.location.href = "/tokens";
              }}
              className="swiss-btn-primary px-5 py-2.5 rounded-full text-xs font-semibold"
            >
              Reload MERIDIAN
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const isProHost =
  typeof window !== "undefined" && window.location.hostname.toLowerCase().startsWith("pro.");

export default function App() {
  return (
    <ErrorBoundary>
      <LanguageProvider>
        <WalletProvider>
          <BrowserRouter>
            <Layout>
              <Suspense fallback={<PageLoader />}>
              <Routes>
                <Route path="/" element={isProHost ? <TerminalPage /> : <HomePage />} />
                <Route path="/tokens" element={<TokensPage />} />
                <Route path="/tokens/:address" element={<TokenDetailPage />} />
                <Route path="/create" element={<CreatePage />} />
                <Route path="/swap" element={<SwapPage />} />
                <Route path="/perps" element={<PerpsPage />} />
                <Route path="/terminal" element={<TerminalPage />} />
                <Route path="/bridge" element={<SwapPage initialMode="bridge" />} />
                <Route path="/pools" element={<PoolsPage />} />
                <Route path="/tools" element={<ToolsPage />} />
                <Route path="/deepx" element={<DeepXPage />} />
                <Route path="/stake" element={<StakePage />} />
                <Route path="/burn" element={<BurnPage />} />
                <Route path="/leaderboard" element={<LeaderboardPage />} />
                <Route path="/analytics" element={<AnalyticsPage />} />
                <Route path="/flywheel" element={<FlywheelPage />} />
                <Route path="/profile" element={<ProfilePage />} />
                <Route path="/docs" element={<DocsPage />} />
                <Route path="/docs/:slug" element={<DocsPage />} />
                <Route path="/claims" element={<SocialClaimsPage />} />
                <Route path="/v4" element={<SocialClaimsPage />} />
                <Route path="/baskets" element={<BasketsPage />} />
                <Route path="/wallet" element={<WalletPage />} />
                <Route path="/mint" element={<MintPage />} />
                <Route path="/privacy" element={<PrivacyPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
              </Suspense>
            </Layout>
          </BrowserRouter>
        </WalletProvider>
      </LanguageProvider>
    </ErrorBoundary>
  );
}
