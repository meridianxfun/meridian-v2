import React, { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Home, Plus, Compass, Layers, ArrowLeftRight, ChevronDown, ShieldCheck, LogOut, User, Menu, X, Search, Send, KeyRound, Sun, Moon, Globe } from "lucide-react";
import { OnyxWordmark } from "./Brand";
import { InkAddress } from "./InkAddress";
import { useWallet } from "../context/WalletContext";
import { useLanguage } from "../context/LanguageContext";
import { SUPPORTED_CHAINS, getChainById } from "../config/chains";
import { ConnectModal } from "./ConnectModal";
import { FaucetModal } from "./FaucetModal";
import { Footer } from "./Footer";
import { LiveActivityTape } from "./LiveActivityTape";

export function Layout({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { address, isConnected, selectedChainId, switchChain, setShowConnectModal, disconnect, privyEnabled, privyUserLabel, hasEmbeddedWallet, exportWallet } = useWallet();
  const { lang, toggleLang, t } = useLanguage();
  const [chainMenuOpen, setChainMenuOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [xStocksOpen, setXStocksOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerSearch, setDrawerSearch] = useState("");
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    try {
      return localStorage.getItem("meridian-theme") === "dark" ? "dark" : "light";
    } catch {
      return "light";
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    try {
      localStorage.setItem("meridian-theme", theme);
    } catch {}
  }, [theme]);

  const toggleTheme = () => setTheme((prev) => (prev === "dark" ? "light" : "dark"));

  const activeChain = getChainById(selectedChainId);

  const isHome = location.pathname === "/";
  const isCreate = location.pathname === "/create";
  const isSwap = location.pathname.startsWith("/swap");
  const isPerps = location.pathname.startsWith("/perps");
  const isTerminal = location.pathname.startsWith("/terminal");
  const isPools = location.pathname.startsWith("/pools");
  const isTools = location.pathname.startsWith("/tools");
  const isTokens = location.pathname.startsWith("/tokens");
  const isVaults = location.pathname.startsWith("/deepx");
  const isStake = location.pathname.startsWith("/stake");
  const isBurn = location.pathname.startsWith("/burn");
  const isLeaderboard = location.pathname.startsWith("/leaderboard");
  const isAnalytics = location.pathname.startsWith("/analytics");
  const isFlywheel = location.pathname.startsWith("/flywheel");
  const isProfile = location.pathname.startsWith("/profile");
  const isProHost =
    typeof window !== "undefined" && window.location.hostname.toLowerCase().startsWith("pro.");
  const isStandalonePro = isProHost || isTerminal;

  if (isStandalonePro) {
    const isProfileTab = location.search.includes("tab=profile");
    return (
      <div className="min-h-screen bg-[#070A10] text-slate-100 flex flex-col">
        <header className="sticky top-0 z-30 w-full border-b border-white/10 bg-[#0B0E14]/95 backdrop-blur-xl">
          <div className="max-w-[1600px] mx-auto px-3 sm:px-5 h-14 flex items-center justify-between gap-2">
            <div className="flex items-center gap-3 sm:gap-5 min-w-0">
              <Link
                to={isProHost ? "/" : "/terminal"}
                className="flex items-center gap-2 shrink-0 hover:opacity-90 transition group"
              >
                <svg
                  viewBox="0 0 68 68"
                  className="w-7 h-7 shrink-0 transition-transform duration-300 group-hover:scale-105"
                  fill="none"
                >
                  <rect width="68" height="68" rx="18" fill="#111622" stroke="rgba(16,185,129,0.45)" strokeWidth="2.5" />
                  <circle cx="34" cy="34" r="19" stroke="#FFFFFF" strokeWidth="3.2" />
                  <ellipse cx="34" cy="34" rx="8.5" ry="19" stroke="#FFFFFF" strokeWidth="2.6" />
                  <line x1="15" y1="34" x2="53" y2="34" stroke="#FFFFFF" strokeWidth="2.4" />
                  <circle cx="34" cy="34" r="4" fill="#10B981" />
                </svg>
                <span className="font-mono font-extrabold tracking-tight text-sm text-white">
                  MERIDIAN
                </span>
                <span className="px-1.5 py-0.5 rounded bg-emerald-500 text-[#070A10] font-mono font-black text-[10px] tracking-wider">
                  PRO
                </span>
              </Link>

              <nav className="hidden md:flex items-center gap-1">
                <Link
                  to={isProHost ? "/" : "/terminal"}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                    (isTerminal || (isProHost && isHome)) && !isProfileTab
                      ? "bg-white/12 text-white"
                      : "text-slate-400 hover:text-white hover:bg-white/[0.05]"
                  }`}
                >
                  {t("Ink Terminal", "Ink 终端")}
                </Link>
                <Link
                  to="/perps"
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                    isPerps
                      ? "bg-white/12 text-white"
                      : "text-slate-400 hover:text-white hover:bg-white/[0.05]"
                  }`}
                >
                  {t("Perps (40×)", "永续 (40×)")}
                </Link>
                <Link
                  to={isProHost ? "/?tab=profile" : "/terminal?tab=profile"}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                    isProfileTab
                      ? "bg-white/12 text-white"
                      : "text-slate-400 hover:text-white hover:bg-white/[0.05]"
                  }`}
                >
                  {t("Profile", "资产")}
                </Link>
                <a
                  href="https://meridianx.fun/swap"
                  className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-400 hover:text-white hover:bg-white/[0.05] transition"
                >
                  {t("Swap", "兑换")}
                </a>
                <a
                  href="https://meridianx.fun/flywheel"
                  className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-400 hover:text-white hover:bg-white/[0.05] transition"
                >
                  {t("Flywheel", "飞轮")}
                </a>
                <a
                  href="https://meridianx.fun"
                  className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-emerald-400/90 hover:text-emerald-300 hover:bg-emerald-500/10 transition"
                >
                  ← {t("Launchpad", "发射台")}
                </a>
              </nav>
            </div>

            <div className="flex items-center gap-2">
              <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/[0.05] border border-white/10 text-[11px] font-mono font-semibold text-slate-300">
                <img src="/logos/ink.svg" alt="Ink" className="w-3.5 h-3.5 rounded-full" />
                Ink
              </span>
              <Link
                to={isProHost ? "/?tab=profile" : "/terminal?tab=profile"}
                title={t("Portfolio & Profile", "我的资产")}
                className={`p-1.5 rounded-lg border transition ${
                  isProfileTab
                    ? "bg-emerald-500/20 border-emerald-400/40 text-emerald-300"
                    : "bg-white/[0.05] border-white/10 text-slate-300 hover:text-white hover:bg-white/[0.1]"
                }`}
              >
                <User className="w-4 h-4" />
              </Link>
              {isConnected && address ? (
                <button
                  type="button"
                  onClick={() => setShowConnectModal(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/30 text-emerald-300 font-mono text-xs font-bold transition"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                  <InkAddress address={address} showAvatar avatarSize={16} />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowConnectModal(true)}
                  className="px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-[#070A10] font-semibold text-xs transition"
                >
                  {t("Connect", "连接钱包")}
                </button>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 w-full">{children}</main>
        <ConnectModal />
      </div>
    );
  }

  return (
    <div className="min-h-screen meridian-guilloche-bg text-[#0B0D12] flex flex-col relative">
      {/* Subtle Ink-Indigo Celestial Ambient Tint */}
      <div
        aria-hidden
        className="pointer-events-none fixed inset-x-0 top-0 h-72 opacity-60 z-0 meridian-ambient"
        style={{
          background:
            "radial-gradient(ellipse 65% 50% at 50% -15%, rgba(88,66,214,0.10), rgba(15,118,110,0.05) 55%, transparent 100%)",
        }}
      />

      {/* Crisp Sticky Banknote Header */}
      <header className="sticky top-0 z-30 w-full border-b border-[#E5E7EB] bg-white/95 backdrop-blur-xl">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 xl:gap-6 min-w-0 shrink-0">
            <Link to="/" aria-label="MERIDIAN home" className="inline-flex items-center hover:opacity-85 transition shrink-0">
              <OnyxWordmark className="text-sm sm:text-base" />
            </Link>

            <nav className="hidden lg:flex items-center gap-0.5">
              <Link
                to="/tokens"
                className={`px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap transition ${
                  isTokens
                    ? "bg-[#0B0D12] text-white"
                    : "text-[#4A5266] hover:text-[#0B0D12] hover:bg-[#0B0D12]/[0.06]"
                }`}
              >
                {t("Markets", "市场")}
              </Link>
              <Link
                to="/swap"
                className={`px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap transition ${
                  isSwap
                    ? "bg-[#0B0D12] text-white"
                    : "text-[#4A5266] hover:text-[#0B0D12] hover:bg-[#0B0D12]/[0.06]"
                }`}
              >
                {t("Swap", "兑换")}
              </Link>
              <Link
                to="/perps"
                className={`px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap transition ${
                  isPerps
                    ? "bg-[#0B0D12] text-white"
                    : "text-[#4A5266] hover:text-[#0B0D12] hover:bg-[#0B0D12]/[0.06]"
                }`}
              >
                {t("Perps", "永续")}
              </Link>
              <Link
                to="/pools"
                className={`px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap transition ${
                  isPools
                    ? "bg-[#0B0D12] text-white"
                    : "text-[#4A5266] hover:text-[#0B0D12] hover:bg-[#0B0D12]/[0.06]"
                }`}
              >
                {t("LP", "流动性")}
              </Link>
              <Link
                to="/deepx"
                className={`px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap transition ${
                  isVaults
                    ? "bg-[#0B0D12] text-white"
                    : "text-[#4A5266] hover:text-[#0B0D12] hover:bg-[#0B0D12]/[0.06]"
                }`}
              >
                {t("Vaults", "金库")}
              </Link>
              <Link
                to="/stake"
                className={`px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap transition ${
                  isStake
                    ? "bg-[#0B0D12] text-white"
                    : "text-[#5842D6] hover:text-[#0B0D12] hover:bg-[#5842D6]/[0.07]"
                }`}
              >
                {t("Stake", "质押")}
              </Link>
              <Link
                to="/create"
                className={`px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap transition ${
                  isCreate
                    ? "bg-[#0B0D12] text-white"
                    : "text-[#4A5266] hover:text-[#0B0D12] hover:bg-[#0B0D12]/[0.06]"
                }`}
              >
                {t("Launch", "发射")}
              </Link>
              <Link
                to="/profile"
                className={`px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap transition ${
                  isProfile
                    ? "bg-[#0B0D12] text-white"
                    : "text-[#4A5266] hover:text-[#0B0D12] hover:bg-[#0B0D12]/[0.06]"
                }`}
              >
                {t("Profile", "我的资产")}
              </Link>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setMoreMenuOpen((v) => !v)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap transition ${
                    isTools || isBurn || isLeaderboard || isAnalytics || isFlywheel
                      ? "bg-[#0B0D12] text-white"
                      : "text-[#4A5266] hover:text-[#0B0D12] hover:bg-[#0B0D12]/[0.06]"
                  }`}
                >
                  {t("More", "更多")}
                  <ChevronDown className="w-3 h-3 opacity-70" />
                </button>
                {moreMenuOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-40"
                      onClick={() => setMoreMenuOpen(false)}
                    />
                    <div className="absolute left-0 mt-2 w-48 rounded-2xl bg-white border border-[#E2E4EA] shadow-xl py-1.5 z-50">
                      {[
                        { to: "/flywheel", label: t("Flywheel", "飞轮机制"), sub: t("Fees, Burns & Stakes", "手续费 · 销毁 · 质押"), active: isFlywheel },
                        { to: "/analytics", label: t("Protocol Analytics", "协议数据看板"), sub: t("TVL, Revenue & Supply", "TVL · 收入 · 通缩"), active: isAnalytics },
                        { to: "/bridge", label: t("All-Chain Bridge", "全链跨链桥"), sub: t("16+ chains ↔ Ink", "16+ 公链 ↔ Ink"), active: location.pathname.startsWith("/bridge") },
                        { to: "/tools", label: t("On-Chain Tools", "链上工具箱"), sub: t("Wrap, Burn, Airdrop", "封装 · 销毁 · 空投"), active: isTools },
                        { to: "/burn", label: t("Burn Dashboard", "销毁看板"), sub: t("$MRDN supply burn", "$MRDN 永久销毁"), active: isBurn },
                        { to: "/leaderboard", label: t("Season 1 Points", "第一季积分"), sub: t("Live leaderboard", "实时排行榜"), active: isLeaderboard },
                        { to: "/baskets", label: t("xStock Baskets", "xStock 篮子"), sub: t("1-tx AI & index equities", "一键买入美股篮子"), active: location.pathname.startsWith("/baskets") },
                        { to: "/wallet", label: t("MERIDIAN Wallet", "MERIDIAN 钱包"), sub: t("Chrome extension for Ink", "Ink 浏览器钱包插件"), active: location.pathname.startsWith("/wallet") },
                        { to: "/mint", label: t("Genesis Pass", "创世通行证"), sub: t("333 on-chain NFT pass", "333 枚链上通行证"), active: location.pathname.startsWith("/mint") },
                        { to: "/claims", label: t("Social Claims & V4", "社交领取与 V4"), sub: t("X, Kick, V4 & Stealth", "社交分润 · V4 · 隐私"), active: location.pathname.startsWith("/claims") || location.pathname.startsWith("/v4") },
                        { to: "/docs", label: t("Docs & Contracts", "协议文档"), sub: t("Ink Mainnet ABIs", "Ink 主网合约"), active: location.pathname.startsWith("/docs") },
                      ].map((item) => (
                        <Link
                          key={item.to}
                          to={item.to}
                          onClick={() => setMoreMenuOpen(false)}
                          className={`block px-3.5 py-2 transition ${
                            item.active
                              ? "bg-[#F3F4F6] text-[#0B0D12]"
                              : "text-[#525866] hover:bg-[#FAFAF8] hover:text-[#0B0D12]"
                          }`}
                        >
                          <div className="text-xs font-semibold text-[#0B0D12]">{item.label}</div>
                          <div className="text-[11px] text-[#6B7280]">{item.sub}</div>
                        </Link>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </nav>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Language Toggle EN / 中文 (Desktop) */}
            <button
              type="button"
              onClick={toggleLang}
              aria-label={lang === "zh" ? "Switch to English" : "切换至中文"}
              title={lang === "zh" ? "Switch to English" : "切换至中文"}
              className="hidden sm:inline-flex items-center gap-1 px-2.5 h-9 bg-white/85 hover:bg-white border border-[#C6D8CE] text-[11px] font-mono font-semibold text-[#3D5A4E] hover:text-[#0B3B2C] transition shrink-0"
            >
              <Globe className="w-3 h-3" />
              <span>{lang === "zh" ? "EN" : "中文"}</span>
            </button>

            {/* Light / Dark Theme Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
              title={theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
              className="inline-flex items-center justify-center w-9 h-9 bg-white/85 hover:bg-white border border-[#C6D8CE] text-[#3D5A4E] hover:text-[#0B3B2C] transition shrink-0"
            >
              {theme === "dark" ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5" />}
            </button>

            {/* Verified xStocks */}
            <button
              type="button"
              onClick={() => setXStocksOpen(true)}
              className="hidden xl:inline-flex items-center gap-1.5 px-3 h-9 text-xs font-mono font-semibold bg-white/85 hover:bg-white border border-[#C6D8CE] text-[#0F6B4E] transition shrink-0 whitespace-nowrap"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              xStocks
            </button>

            {/* Ink Chain Switcher */}
            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => setChainMenuOpen((v) => !v)}
                aria-label={`Network: ${activeChain.name}`}
                className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 h-9 text-xs font-semibold bg-white/85 hover:bg-white border border-[#C6D8CE] text-[#0B3B2C] transition"
              >
                <img
                  src="/logos/ink.svg"
                  alt="Ink"
                  className="w-4 h-4 rounded-full object-cover shrink-0"
                />
                <span className="hidden sm:inline">{activeChain.name}</span>
                <ChevronDown className="hidden sm:block w-3 h-3 text-[#4C6B5E]" />
              </button>

              {chainMenuOpen && (
                <div
                  className="absolute right-0 mt-1.5 w-48 bg-white border border-[#C6D8CE] p-1 shadow-xl z-40"
                  onMouseLeave={() => setChainMenuOpen(false)}
                >
                  {SUPPORTED_CHAINS.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        switchChain(c.id);
                        setChainMenuOpen(false);
                      }}
                      className={`w-full flex items-center justify-between px-3 py-2 text-xs transition ${
                        c.id === selectedChainId
                          ? "bg-[#E7F5EE] text-[#0B3B2C] font-semibold"
                          : "text-[#3D5A4E] hover:bg-[#F2F6F3] hover:text-[#0B3B2C]"
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <img src="/logos/ink.svg" alt="Ink" className="w-4 h-4 rounded-full object-cover" />
                        {c.name}
                      </span>
                      <span className="text-[10px] font-mono text-[#5B786C]">{c.id}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Connect / Account */}
            {isConnected && address ? (
              <div className="inline-flex items-center gap-1 bg-white/90 border border-[#C6D8CE] px-2.5 sm:pl-3 sm:pr-1.5 h-9 shrink-0">
                <Link
                  to="/profile"
                  className="inline-flex items-center gap-1.5 hover:opacity-80 transition sm:mr-1"
                  title={privyUserLabel ? `${privyUserLabel} · Open Profile` : "Open Profile"}
                >
                  <span className="w-2 h-2 rounded-full bg-[#0F6B4E] shrink-0" />
                  <span className="text-[11px] sm:text-xs font-mono font-medium text-[#0B3B2C] whitespace-nowrap">
                    <InkAddress address={address} showAvatar avatarSize={16} />
                  </span>
                </Link>
                <Link
                  to="/profile?tab=send"
                  title="Send Token"
                  className="hidden sm:inline-flex p-1 text-[#4C6B5E] hover:text-[#0F6B4E] hover:bg-[#E7F5EE] transition"
                >
                  <Send className="w-3 h-3" />
                </Link>
                {hasEmbeddedWallet && (
                  <button
                    type="button"
                    onClick={() => exportWallet().catch(() => {})}
                    title="Export Private Key (Privy)"
                    className="hidden sm:inline-flex p-1 text-[#4C6B5E] hover:text-amber-700 hover:bg-amber-50 transition"
                  >
                    <KeyRound className="w-3 h-3" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={disconnect}
                  title="Disconnect"
                  className="hidden sm:inline-flex p-1 text-[#4C6B5E] hover:text-[#0B3B2C] hover:bg-black/5 transition"
                >
                  <LogOut className="w-3 h-3" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setShowConnectModal(true)}
                className="banknote-btn-primary px-4 sm:px-5 h-9 text-[11px] font-mono uppercase tracking-[0.14em] font-semibold whitespace-nowrap shrink-0"
              >
                {privyEnabled ? t("Sign in", "登录") : t("Connect", "连接钱包")}
              </button>
            )}

            {/* Mobile / Tablet Slide-Over Menu Trigger */}
            <button
              type="button"
              aria-label="Open menu"
              onClick={() => setDrawerOpen(true)}
              className="lg:hidden inline-flex items-center justify-center w-8 h-8 rounded-full bg-white border border-[#E2E4EA] text-[#0B0D12] hover:bg-[#F3F4F6] transition shrink-0"
            >
              <Menu className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Slide-Over Mobile Menu Drawer — Clean Grouped Banknote Layout */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#0B0D12]/45 backdrop-blur-xs flex justify-end lg:hidden"
          onClick={() => setDrawerOpen(false)}
        >
          <div
            className="w-[86%] max-w-[340px] h-full bg-white border-l border-[#E5E7EB] shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Fixed Top Drawer Header (never clipped) */}
            <div className="shrink-0 px-4 pt-4 pb-3 border-b border-[#E5E7EB] bg-[#FAFAFB] flex items-center justify-between gap-2">
              <Link
                to="/"
                onClick={() => setDrawerOpen(false)}
                className="inline-flex items-center gap-2"
              >
                <OnyxWordmark className="text-sm" />
                <span className="text-[9px] font-mono uppercase tracking-[0.14em] px-1.5 py-0.5 bg-[#0B0D12] text-white">
                  V2
                </span>
              </Link>
              <button
                type="button"
                aria-label="Close menu"
                onClick={() => setDrawerOpen(false)}
                className="w-8 h-8 inline-flex items-center justify-center border border-[#E5E7EB] bg-white text-[#4A5266] hover:text-[#0B0D12] transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto px-4 py-3.5 space-y-4">
              {/* Compact Search */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const q = drawerSearch.trim();
                  setDrawerOpen(false);
                  navigate(q ? `/tokens?q=${encodeURIComponent(q)}` : "/tokens");
                }}
                className="relative"
              >
                <Search className="w-3.5 h-3.5 text-[#646B7D] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={drawerSearch}
                  onChange={(e) => setDrawerSearch(e.target.value)}
                  placeholder={t("Search tokens or pairs...", "搜索代币或交易对...")}
                  className="w-full h-9 pl-9 pr-3 bg-white border border-[#E5E7EB] text-xs text-[#0B0D12] placeholder:text-[#8D93A5] focus:outline-none focus:border-[#0B0D12]"
                />
              </form>

              {/* Connected Wallet Card */}
              {isConnected && address && (
                <div className="bg-white border border-[#E5E7EB] p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <Link
                      to="/profile"
                      onClick={() => setDrawerOpen(false)}
                      className="inline-flex items-center gap-1.5 text-xs font-mono font-semibold text-[#0B0D12]"
                    >
                      <span className="w-2 h-2 rounded-full bg-[#0F766E]" />
                      <InkAddress address={address} showAvatar avatarSize={16} />
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        disconnect();
                        setDrawerOpen(false);
                      }}
                      className="inline-flex items-center gap-1 px-2 py-0.5 border border-[#E5E7EB] text-[10px] font-mono text-[#4A5266] hover:text-[#0B0D12]"
                    >
                      <LogOut className="w-3 h-3" />
                      {t("Logout", "断开")}
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Link
                      to="/profile?tab=send"
                      onClick={() => setDrawerOpen(false)}
                      className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 bg-[#F2F0FA] border border-[#E5E7EB] text-[#5842D6] text-[11px] font-semibold"
                    >
                      <Send className="w-3 h-3" />
                      {t("Send", "转账")}
                    </Link>
                    {hasEmbeddedWallet && (
                      <button
                        type="button"
                        onClick={() => {
                          setDrawerOpen(false);
                          exportWallet().catch(() => {});
                        }}
                        className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold"
                      >
                        <KeyRound className="w-3 h-3" />
                        {t("Export Key", "私钥")}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Grouped Compact Navigation */}
              {(
                [
                  {
                    heading: t("TRADE", "交易"),
                    items: [
                      { label: t("Markets", "市场"), sub: t("Live Ink tokens", "Ink 实时市场"), to: "/tokens" },
                      { label: t("Swap", "兑换"), sub: t("V4 instant route", "V4 极速兑换"), to: "/swap" },
                      { label: t("Bridge", "跨链桥"), sub: t("16+ chains ↔ Ink", "16+ 公链跨链"), to: "/bridge" },
                      { label: t("Perps", "永续合约"), sub: t("Up to 40× Hyperliquid", "最高 40× 杠杆"), to: "/perps" },
                    ],
                  },
                  {
                    heading: t("LAUNCH & EARN", "发射与收益"),
                    items: [
                      { label: t("Launch Token", "发射代币"), sub: t("100% locked V4 LP", "100% 锁池发射"), to: "/create" },
                      { label: t("CLMM Pools", "集中流动性"), sub: t("Add & manage LP", "添加与管理 LP"), to: "/pools" },
                      { label: t("Vaults", "杠杆金库"), sub: t("3× / 5× xStocks", "3× / 5× 美股金库"), to: "/deepx" },
                      { label: t("Stake $MRDN", "质押 $MRDN"), sub: t("On-chain staking", "链上质押分红"), to: "/stake" },
                    ],
                  },
                  {
                    heading: t("PROTOCOL", "协议与工具"),
                    items: [
                      { label: t("Profile", "我的资产"), sub: t("Portfolio & rewards", "资产与收益"), to: "/profile" },
                      { label: t("Tools", "链上工具"), sub: t("Wrap, Burn, Multisend", "工具箱"), to: "/tools" },
                      { label: t("Burn", "回购销毁"), sub: t("$MRDN burn ledger", "销毁账本"), to: "/burn" },
                      { label: t("Flywheel", "飞轮机制"), sub: t("Protocol loop", "协议飞轮"), to: "/flywheel" },
                      { label: t("Analytics", "数据看板"), sub: t("TVL & volume", "实时数据"), to: "/analytics" },
                      { label: t("Leaderboard", "排行榜"), sub: t("Points & ranks", "积分排行"), to: "/leaderboard" },
                      { label: t("xStock Baskets", "xStock 篮子"), sub: t("1-tx equity baskets", "一键买入美股篮子"), to: "/baskets" },
                      { label: t("MERIDIAN Wallet", "MERIDIAN 钱包"), sub: t("Ink browser extension", "Ink 钱包插件"), to: "/wallet" },
                      { label: t("Genesis Pass", "创世通行证"), sub: t("333 on-chain NFT pass", "333 枚链上通行证"), to: "/mint" },
                      { label: t("Social Claims & V4", "社交领取与 V4"), sub: t("X, Kick & V4 hooks", "社交分润与 V4"), to: "/claims" },
                      { label: t("Docs", "协议文档"), sub: t("Contracts & guides", "合约与指南"), to: "/docs" },
                    ],
                  },
                ] as const
              ).map((group) => (
                <div key={group.heading} className="space-y-1.5">
                  <div className="text-[9.5px] font-mono font-bold uppercase tracking-[0.18em] text-[#646B7D] px-1">
                    {group.heading}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {group.items.map((item) => {
                      const active = location.pathname.startsWith(item.to);
                      return (
                        <Link
                          key={item.to}
                          to={item.to}
                          onClick={() => setDrawerOpen(false)}
                          className={`px-2.5 py-2 border text-left transition ${
                            active
                              ? "bg-[#0B0D12] text-white border-[#0B0D12]"
                              : "bg-white/90 text-[#0B0D12] border-[#E5E7EB] hover:border-[#0B0D12]"
                          }`}
                        >
                          <div className="text-xs font-semibold leading-tight truncate">{item.label}</div>
                          <div
                            className={`text-[10px] leading-tight mt-0.5 truncate ${
                              active ? "text-[#CBD5E1]" : "text-[#646B7D]"
                            }`}
                          >
                            {item.sub}
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            {/* Fixed Bottom Utility Bar */}
            <div className="shrink-0 px-4 py-3 border-t border-[#E5E1D8] bg-[#FAF8F4] space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={toggleTheme}
                  className="inline-flex items-center justify-center gap-1.5 h-9 bg-white border border-[#E5E7EB] text-xs font-mono font-semibold text-[#0B0D12] transition"
                >
                  {theme === "dark" ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5" />}
                  {theme === "dark" ? t("Light", "浅色") : t("Dark", "深色")}
                </button>
                <button
                  type="button"
                  onClick={toggleLang}
                  className="inline-flex items-center justify-center gap-1.5 h-9 bg-white border border-[#E5E7EB] text-xs font-mono font-semibold text-[#0B0D12] transition"
                >
                  <Globe className="w-3.5 h-3.5" />
                  {lang === "zh" ? "English" : "中文"}
                </button>
              </div>
              {!isConnected && (
                <button
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
                    setShowConnectModal(true);
                  }}
                  className="w-full banknote-btn-primary h-10 text-xs font-mono uppercase tracking-[0.14em] font-semibold"
                >
                  {privyEnabled ? t("Sign in", "登录") : t("Connect wallet", "连接钱包")}
                </button>
              )}
              <div className="grid grid-cols-2 gap-2">
                <a
                  href="https://github.com/meridianxfun/meridian"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 h-8 bg-white border border-[#E5E7EB] hover:border-[#0B0D12] text-[11px] font-mono font-semibold text-[#4A5266] hover:text-[#0B0D12] transition"
                >
                  GitHub
                </a>
                <a
                  href="https://x.com/Meridianfun"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 h-8 bg-white border border-[#E5E7EB] hover:border-[#0B0D12] text-[11px] font-mono font-semibold text-[#4A5266] hover:text-[#0B0D12] transition"
                >
                  @Meridianfun
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Live On-Chain Activity Tape */}
      <LiveActivityTape />

      {/* Page Body */}
      <div className="flex-1 w-full pb-32 md:pb-12 relative z-10">
        {children}
      </div>

      {/* Editorial Footer */}
      <Footer />

      {/* Mobile-Only Flush Bottom Bar (anchored cleanly at bottom edge, never floating over cards) */}
      <nav
        aria-label="Primary"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#E5E7EB] px-3 py-2 flex items-center justify-around shadow-[0_-4px_16px_rgba(11,13,18,0.06)]"
        style={{ paddingBottom: "max(0.5rem, env(safe-area-inset-bottom))" }}
      >
        <button
          type="button"
          aria-label="Home"
          onClick={() => navigate("/")}
          className={`w-11 h-10 rounded-xl flex items-center justify-center transition ${
            isHome ? "text-[#0B0D12] bg-black/[0.06]" : "text-[#6B7280] hover:text-[#0B0D12]"
          }`}
        >
          <Home className="w-[18px] h-[18px]" />
        </button>

        <button
          type="button"
          aria-label="Markets"
          onClick={() => navigate("/tokens")}
          className={`w-10 h-10 rounded-xl flex items-center justify-center transition ${
            isTokens ? "text-[#0B0D12] bg-black/[0.06]" : "text-[#6B7280] hover:text-[#0B0D12]"
          }`}
        >
          <Compass className="w-[18px] h-[18px]" />
        </button>

        <button
          type="button"
          aria-label="Swap"
          onClick={() => navigate("/swap")}
          className={`w-10 h-10 rounded-xl flex items-center justify-center transition ${
            isSwap ? "text-[#0B0D12] bg-black/[0.06]" : "text-[#6B7280] hover:text-[#0B0D12]"
          }`}
        >
          <ArrowLeftRight className="w-[18px] h-[18px]" />
        </button>

        <button
          type="button"
          aria-label="Launch"
          onClick={() => navigate("/create")}
          className={`w-11 h-10 rounded-xl flex items-center justify-center transition ${
            isCreate
              ? "swiss-btn-primary"
              : "bg-emerald-600/10 text-emerald-700 hover:bg-emerald-600/15"
          }`}
        >
          <Plus className="w-5 h-5" />
        </button>

        <button
          type="button"
          aria-label="MeridianX Vaults"
          onClick={() => navigate("/deepx")}
          className={`w-11 h-10 rounded-xl flex items-center justify-center transition ${
            isVaults ? "text-[#0B0D12] bg-black/[0.06]" : "text-[#6B7280] hover:text-[#0B0D12]"
          }`}
        >
          <Layers className="w-[18px] h-[18px]" />
        </button>

        <button
          type="button"
          aria-label="Profile"
          onClick={() => navigate("/profile")}
          className={`w-11 h-10 rounded-xl flex items-center justify-center transition ${
            isProfile ? "text-[#0B0D12] bg-black/[0.06]" : "text-[#6B7280] hover:text-[#0B0D12]"
          }`}
        >
          <User className="w-[18px] h-[18px]" />
        </button>
      </nav>

      <ConnectModal />
      <FaucetModal open={xStocksOpen} onClose={() => setXStocksOpen(false)} />
    </div>
  );
}
