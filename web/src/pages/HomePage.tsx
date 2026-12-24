import { useState } from "react";
import { Link } from "react-router-dom";
import { parseEther } from "viem";
import { ArrowRight, Crown, Flame, Loader2, Sparkles, Zap } from "lucide-react";
import { getPairTicker } from "../config/stocks";
import { StockBadge, TokenAvatar, formatUsd } from "../components/Brand";
import { TokenExplorer } from "../components/TokenExplorer";
import { LiveActivityFeed } from "../components/LiveActivityFeed";
import { useLaunchpadData } from "../hooks/useLaunchpadData";
import { useWallet } from "../context/WalletContext";
import { useLanguage } from "../context/LanguageContext";
import { getChainById } from "../config/chains";

export function HomePage() {
  const { tokens, vaults, anchors, loading, refresh } = useLaunchpadData();
  const {
    address,
    isConnected,
    selectedChainId,
    chainId,
    publicClient,
    walletClient,
    switchChain,
    setShowConnectModal,
  } = useWallet();
  const { lang, t } = useLanguage();
  const activeChain = getChainById(selectedChainId);
  const [quickBusy, setQuickBusy] = useState<string | null>(null);
  const [quickMsg, setQuickMsg] = useState<string | null>(null);

  const rankedTokens = [...tokens].sort(
    (a, b) => b.volume24hUsd - a.volume24hUsd || b.fdvUsd - a.fdvUsd
  );
  const kingToken = rankedTokens[0] ?? null;
  const leadingTokens = rankedTokens.slice(0, 3);

  const handleQuickBuyEth = async (ethAmount: string) => {
    if (!kingToken) return;
    setQuickMsg(null);
    if (!isConnected || !address) {
      setShowConnectModal(true);
      return;
    }
    setQuickBusy(ethAmount);
    try {
      if (chainId !== selectedChainId) await switchChain(selectedChainId);
      if (!walletClient) throw new Error("Wallet client not ready");
      const SWAP_ROUTER_02 = "0x177778F19E89dD1012BdBe603F144088A95C4B53" as const;
      const WETH = "0x4200000000000000000000000000000000000006" as const;
      const routerAbi = [
        {
          type: "function",
          name: "exactInputSingle",
          stateMutability: "payable",
          inputs: [
            {
              name: "params",
              type: "tuple",
              components: [
                { name: "tokenIn", type: "address" },
                { name: "tokenOut", type: "address" },
                { name: "fee", type: "uint24" },
                { name: "recipient", type: "address" },
                { name: "amountIn", type: "uint256" },
                { name: "amountOutMinimum", type: "uint256" },
                { name: "sqrtPriceLimitX96", type: "uint160" },
              ],
            },
          ],
          outputs: [{ name: "amountOut", type: "uint256" }],
        },
      ] as const;
      const value = parseEther(ethAmount);
      const hash = await walletClient.writeContract({
        address: SWAP_ROUTER_02,
        abi: routerAbi,
        functionName: "exactInputSingle",
        args: [
          {
            tokenIn: WETH,
            tokenOut: kingToken.address,
            fee: 10000,
            recipient: address,
            amountIn: value,
            amountOutMinimum: 0n,
            sqrtPriceLimitX96: 0n,
          },
        ],
        value,
        account: address,
        chain: walletClient.chain,
      });
      await publicClient.waitForTransactionReceipt({ hash });
      setQuickMsg(`Bought ${ethAmount} ETH of $${kingToken.symbol}!`);
      await refresh();
    } catch (e: any) {
      setQuickMsg(e?.shortMessage || e?.message || "Quick buy failed");
    } finally {
      setQuickBusy(null);
    }
  };

  const totalVolume24h = tokens.reduce((s, t) => s + t.volume24hUsd, 0);
  const totalTrades = tokens.reduce((s, t) => s + t.tradeCount, 0);
  const totalFeesUsd = tokens.reduce((s, t) => s + t.claimedFeesUsd + t.unclaimedFeesUsd, 0);
  const totalVolumeAllTime = Math.max(totalVolume24h, totalFeesUsd * 200);
  const totalBurnedTokens = tokens.reduce((s, t) => s + t.totalTokensBurned, 0);
  const totalBurnedUsd = tokens.reduce((s, t) => s + t.totalTokensBurned * t.priceUsd, 0);
  const mrdnToken = tokens.find(
    (t) => t.address.toLowerCase() === "0xe7d95af2a587407fcefc732c8755c3a693bf37e6"
  );
  const mrdnBurned = mrdnToken?.totalTokensBurned ?? 0;
  const mrdnBurnPct =
    mrdnToken && mrdnToken.totalSupply > 0 ? (mrdnBurned / mrdnToken.totalSupply) * 100 : 0;
  const totalVaultTvl = vaults.reduce((s, v) => s + v.tvlUsd, 0);

  const fmtCompact = (n: number) => {
    if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`;
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
    if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
    return n.toFixed(0);
  };

  return (
    <main className="w-full max-w-6xl mx-auto px-4 sm:px-6 pt-8 sm:pt-12 space-y-12">
      {/* MERIDIAN V2 — Banknote / Guilloché Editorial Hero with Engraved Armillary Sphere */}
      <section className="space-y-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
          <div className="lg:col-span-7 space-y-5">
            <div className="inline-flex items-center gap-2 pl-1.5 pr-3 py-1 bg-white/90 border border-[#E5E7EB] max-w-full overflow-hidden">
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 text-[10px] font-mono font-bold uppercase tracking-[0.14em] bg-[#0B0D12] text-[#FFFFFF] whitespace-nowrap shrink-0">
                <span className="w-1.5 h-1.5 rounded-full bg-[#10B981] animate-pulse" />
                {t("Series V2 · Ink Mainnet", "V2 纪元 · Ink 主网")}
              </span>
              <span className="hidden xs:flex sm:flex items-center -space-x-1.5 shrink-0">
                {["ETH", "USDC", "QUOTRON", "NVDA", "AAPL"].map((s) => (
                  <StockBadge key={s} symbol={s} size="xs" />
                ))}
              </span>
              <span className="text-[11px] font-mono text-[#525A6E] truncate">
                {anchors.length || 30} {t("Ink V4 pairs", "个 Ink V4 交易对")}
              </span>
            </div>

            <h1
              className={`font-serif tracking-tight text-[#0B0D12] max-w-3xl ${
                lang === "zh"
                  ? "text-3xl sm:text-5xl lg:text-[52px] leading-[1.15]"
                  : "text-4xl sm:text-6xl lg:text-[64px] leading-[1.02]"
              }`}
            >
              {lang === "zh" ? (
                <>
                  Ink 链上的新一代<em className="italic text-[#059669]">全资产发射台</em>。
                </>
              ) : (
                <>
                  The launchpad for <em className="italic text-[#059669]">next-gen</em> tokens on Ink.
                </>
              )}
            </h1>

            <p className="max-w-xl text-sm sm:text-base text-[#4A5266] leading-relaxed">
              {lang === "zh" ? (
                <>
                  在官方 Uniswap V4 联合曲线上无许可发射代币，支持配对{" "}
                  <span className="font-semibold text-[#0B0D12]">ETH、USDC、QUOTRON</span> 或官方 Ink{" "}
                  <span className="font-semibold text-[#0B0D12]">xStocks</span> 美股代币 — 首个区块即被 DexScreener 实时收录。
                </>
              ) : (
                <>
                  Launch permissionless coins on an official Uniswap V4 bonding curve paired with{" "}
                  <span className="font-semibold text-[#0B0D12]">ETH, USDC, QUOTRON</span>, or official Ink{" "}
                  <span className="font-semibold text-[#0B0D12]">xStocks</span> — indexed live on DexScreener from block one.
                </>
              )}
            </p>

            <div className="flex flex-wrap items-center gap-x-3.5 gap-y-3 pt-1">
              <Link
                to="/create"
                className="banknote-btn-primary inline-flex items-center gap-2 px-6 py-3 text-xs font-mono uppercase tracking-[0.14em] font-semibold"
              >
                {t("Launch a token", "发射代币")}
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/pools"
                className="inline-flex items-center gap-1.5 px-4 py-3 bg-white/90 border border-[#E5E7EB] hover:border-[#0B0D12] text-xs font-mono uppercase tracking-[0.12em] font-semibold text-[#0B0D12] transition"
              >
                {t("CLMM Pools", "集中流动性池")}
              </Link>
              <Link
                to="/bridge"
                className="inline-flex items-center gap-1.5 px-4 py-3 bg-white/75 border border-[#E5E7EB] hover:border-[#0B0D12] text-xs font-mono uppercase tracking-[0.12em] font-semibold text-[#4A5266] hover:text-[#0B0D12] transition"
              >
                {t("Bridge", "跨链桥")}
              </Link>
            </div>
          </div>

          {/* Crisp White Animated Armillary Sphere Engraving Plate */}
          <div className="lg:col-span-5">
            <div className="meridian-float-soft relative h-72 sm:h-80 lg:h-[360px] p-1.5 border border-[#E5E7EB] bg-white shadow-[0_14px_34px_-22px_rgba(11,13,18,0.18)]">
              <div className="meridian-armillary-plate relative w-full h-full overflow-hidden border border-[#E5E7EB] bg-gradient-to-br from-[#FFFFFF] via-[#FFFFFF] to-[#F3FAF6]">
                {/* Horizontal Fine Engraving Sky Lines */}
                <div
                  aria-hidden
                  className="absolute inset-0 opacity-35 pointer-events-none"
                  style={{
                    backgroundImage:
                      "repeating-linear-gradient(0deg, rgba(11,13,18,0.045) 0 1px, transparent 1px 5px)",
                  }}
                />

                {/* Animated Dual-Axis Classical Armillary Sphere SVG */}
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <svg viewBox="0 0 320 320" className="w-64 h-64 sm:w-72 sm:h-72">
                    {/* Counter-rotating outer emerald celestial rosette */}
                    <g fill="none" stroke="#10B981" strokeOpacity="0.22" strokeWidth="0.7" className="meridian-spin-reverse">
                      <circle cx="160" cy="160" r="142" strokeDasharray="2 3" />
                      <circle cx="160" cy="160" r="130" />
                      {Array.from({ length: 12 }).map((_, i) => (
                        <ellipse
                          key={i}
                          cx="160"
                          cy="160"
                          rx="128"
                          ry="40"
                          transform={`rotate(${i * 15} 160 160)`}
                        />
                      ))}
                    </g>
                    {/* Slowly rotating engraved Obsidian & Emerald Armillary Sphere */}
                    <g className="meridian-spin-slow" fill="none">
                      <circle cx="160" cy="160" r="92" stroke="#0B0D12" strokeWidth="1.45" />
                      <circle cx="160" cy="160" r="85" stroke="#10B981" strokeOpacity="0.55" strokeWidth="0.8" strokeDasharray="3 3" />
                      <ellipse cx="160" cy="160" rx="44" ry="92" stroke="#0B0D12" strokeWidth="1.2" />
                      <ellipse cx="160" cy="160" rx="70" ry="92" stroke="#059669" strokeOpacity="0.5" strokeWidth="0.85" />
                      <ellipse cx="160" cy="160" rx="92" ry="30" stroke="#0B0D12" strokeWidth="1.15" />
                      <ellipse cx="160" cy="160" rx="92" ry="60" stroke="#10B981" strokeOpacity="0.38" strokeWidth="0.8" />
                      {/* Ecliptic diagonal band */}
                      <ellipse cx="160" cy="160" rx="92" ry="22" transform="rotate(-23.5 160 160)" stroke="#059669" strokeWidth="1.45" />
                      <line x1="160" y1="54" x2="160" y2="266" stroke="#0B0D12" strokeOpacity="0.4" strokeWidth="1" />
                      <line x1="54" y1="160" x2="266" y2="160" stroke="#0B0D12" strokeOpacity="0.35" strokeWidth="0.9" />
                      {/* Orbiting satellite node */}
                      <circle cx="252" cy="160" r="3.2" fill="#10B981" />
                      <circle cx="68" cy="160" r="2.4" fill="#0B0D12" />
                    </g>
                    {/* Engraved Central Meridian Globe Core */}
                    <circle cx="160" cy="160" r="15" fill="#0B0D12" />
                    <circle cx="160" cy="160" r="9.5" fill="none" stroke="#FFFFFF" strokeWidth="1.1" />
                    <circle cx="160" cy="160" r="3.6" fill="#10B981" className="meridian-pulse-dot" />
                  </svg>
                </div>

                {/* Top Corner Banknote Serial & Pair */}
                <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
                  <Link
                    to="/swap"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white/95 border border-[#E5E7EB] text-[11px] font-mono font-semibold text-[#0B0D12] hover:border-[#0B0D12] transition"
                  >
                    <StockBadge symbol="NVDA" size="xs" />
                    <span>wNVDAx</span>
                    <span className="text-[#059669]">1% V4</span>
                  </Link>
                  <span className="px-2.5 py-1 bg-white/95 border border-[#E5E7EB] text-[10px] font-mono font-semibold tracking-[0.14em] text-[#0B0D12]">
                    № 57073
                  </span>
                </div>

                {/* Bottom Banknote Plate Caption */}
                <div className="absolute bottom-3 inset-x-3 pt-2.5 border-t border-[#E5E7EB] flex items-end justify-between gap-2 bg-gradient-to-t from-white via-white/90 to-transparent">
                  <div>
                    <div className="font-serif text-lg sm:text-xl text-[#0B0D12] leading-none tracking-wide">
                      MERIDIAN
                    </div>
                    <div className="text-[9.5px] font-mono uppercase tracking-[0.18em] text-[#525B6C] mt-1">
                      Ink Mainnet · 100% Locked V4 LP
                    </div>
                  </div>
                  <div className="flex items-center -space-x-1.5 bg-white/95 px-2 py-1 border border-[#E5E7EB]">
                    {["ETH", "USDC", "TSLA", "SPY"].map((s) => (
                      <StockBadge key={s} symbol={s} size="xs" />
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Banknote 4-Column Hairline Ledger Figures */}
        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-x-6 gap-y-6 pt-2">
          <div className="border-t border-[#B8CEC1] pt-4">
            <dt className="text-[11px] font-mono uppercase tracking-wider text-[#4A5266]">{t("Total Volume", "总交易量")}</dt>
            <dd className="mt-1.5 text-2xl sm:text-3xl font-bold font-mono text-[#0B0D12] tracking-tight">
              {formatUsd(totalVolumeAllTime)}
            </dd>
            <dd className="mt-1 text-xs text-[#4A5266] font-mono">
              24h {formatUsd(totalVolume24h)} · {totalTrades} {t("trades", "笔交易")}
            </dd>
          </div>

          <Link to="/burn" className="border-t border-[#B8CEC1] pt-4 group block">
            <dt className="inline-flex items-center gap-1 text-[11px] font-mono uppercase tracking-wider text-[#4A5266] group-hover:text-orange-600 transition">
              <Flame className="w-3.5 h-3.5 text-orange-500" />
              {t("Buyback & Burn", "回购与销毁")}
            </dt>
            <dd className="mt-1.5 text-2xl sm:text-3xl font-bold font-mono text-orange-600 tracking-tight">
              {fmtCompact(totalBurnedTokens)}
            </dd>
            <dd className="mt-1 text-xs text-[#4A5266] font-mono">
              {mrdnBurned > 0
                ? `${mrdnBurnPct.toFixed(2)}% $MRDN · ${formatUsd(totalBurnedUsd)}`
                : `${formatUsd(totalBurnedUsd)} ${t("burned", "已销毁")}`}
            </dd>
          </Link>

          <div className="border-t border-[#B8CEC1] pt-4">
            <dt className="text-[11px] font-mono uppercase tracking-wider text-[#4A5266]">{t("Creator & Burn Fees", "创作者与销毁手续费")}</dt>
            <dd className="mt-1.5 text-2xl sm:text-3xl font-bold font-mono text-[#0F5C43] tracking-tight">
              {formatUsd(totalFeesUsd)}
            </dd>
            <dd className="mt-1 text-xs text-[#4A5266] font-mono">1% Uniswap V4 LP</dd>
          </div>

          <div className="border-t border-[#B8CEC1] pt-4">
            <dt className="text-[11px] font-mono uppercase tracking-wider text-[#4A5266]">{t("Tokens & Pairs", "代币与交易对")}</dt>
            <dd className="mt-1.5 text-2xl sm:text-3xl font-bold font-mono text-[#0B0D12] tracking-tight">
              {tokens.length}
            </dd>
            <dd className="mt-1 text-xs text-[#4A5266] font-mono">
              {anchors.length || 31} {t("verified Ink pairs", "个已验证 Ink 交易对")}
            </dd>
          </div>
        </dl>
      </section>

      {/* Banknote Deep Emerald MeridianX Vaults Banner */}
      <Link
        to="/deepx"
        className="group relative flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl bg-[#0B0D12] border border-[#185843] text-[#FFFFFF] px-6 py-5 overflow-hidden shadow-sm hover:shadow-md transition"
      >
        <div className="pointer-events-none absolute -right-12 -top-12 w-56 h-56 rounded-full bg-emerald-400/20 blur-3xl group-hover:bg-emerald-300/30 transition-colors duration-500" />
        <svg
          viewBox="0 0 180 180"
          className="pointer-events-none absolute -right-6 -bottom-10 w-44 h-44 opacity-[0.18] meridian-spin-slow"
        >
          <circle cx="90" cy="90" r="78" fill="none" stroke="#6EE7B7" strokeWidth="1.2" />
          <ellipse cx="90" cy="90" rx="36" ry="78" fill="none" stroke="#FFFFFF" strokeWidth="1" />
          <line x1="90" y1="12" x2="90" y2="168" stroke="#FFFFFF" strokeWidth="1" />
          <line x1="12" y1="90" x2="168" y2="90" stroke="#FFFFFF" strokeWidth="1" />
        </svg>
        <div className="flex items-center gap-4 min-w-0 relative z-10">
          <div className="w-12 h-12 rounded-lg bg-white/10 border border-emerald-200/20 flex items-center justify-center shrink-0">
            <Sparkles className="w-5 h-5 text-emerald-300" />
          </div>
          <div className="min-w-0">
            <div className="font-serif text-xl sm:text-2xl leading-tight">
              {lang === "zh" ? (
                <>
                  MeridianX 杠杆金库，<em className="italic text-emerald-300">3× 与 5× 杠杆</em>
                </>
              ) : (
                <>
                  MeridianX Vaults, <em className="italic text-emerald-300">3× &amp; 5× leverage</em>
                </>
              )}
            </div>
            <div className="text-xs text-emerald-100/75 mt-0.5">
              {t("Zero liquidations · Backed by official Ink xStocks", "零清算 · 由官方 Ink xStocks 美股资产支撑")}
              {totalVaultTvl > 0 ? ` · TVL ${formatUsd(totalVaultTvl)}` : ` · ${vaults.length} ${t("active vaults", "个活跃金库")}`}
            </div>
          </div>
        </div>
        <span className="relative z-10 inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#FFFFFF] text-[#0B0D12] group-hover:bg-emerald-300 text-xs font-semibold transition self-start sm:self-center shrink-0">
          {t("Open vaults", "打开金库")}
          <ArrowRight className="w-3.5 h-3.5" />
        </span>
      </Link>

      {/* Living Official Pairs Marquee */}
      <section className="relative overflow-hidden py-1 -mx-4 sm:mx-0">
        <div className="pointer-events-none absolute inset-y-0 left-0 w-12 bg-gradient-to-r from-[#FFFFFF] to-transparent z-10" />
        <div className="pointer-events-none absolute inset-y-0 right-0 w-12 bg-gradient-to-l from-[#FFFFFF] to-transparent z-10" />
        <div className="meridian-marquee-track gap-2">
          {[0, 1].map((dup) => (
            <div key={dup} className="flex items-center gap-2 pr-2">
              {["ETH", "USDC", "BEAST", "QUOTRON", "NVDA", "AAPL", "TSLA", "MSFT", "COIN", "GOOGL", "AMZN", "KBTC", "WEETH", "PLTR", "MSTR", "WSPY"].map(
                (sym) => (
                  <Link
                    key={`${dup}-${sym}`}
                    to={`/create?anchor=${sym}`}
                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md bg-white/90 border border-[#E5E7EB] hover:border-[#0B0D12] transition text-xs font-semibold text-[#0B0D12] shrink-0"
                  >
                    <StockBadge symbol={sym} size="xs" />
                    <span>{getPairTicker(sym)}</span>
                  </Link>
                )
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Ranked Leading Tokens (№ 1 · № 2 · № 3) with Guilloché Watermark + Quick-Buy on № 1 */}
      {leadingTokens.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-end justify-between gap-4 border-b border-[#E5E7EB] pb-3">
            <div>
              <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-[#4A5266]">
                {t("Leading Issues · Live on Ink", "领跑资产 · Ink 主网实时")}
              </div>
              <h2 className="font-serif text-2xl sm:text-3xl text-[#0B0D12] mt-0.5">
                {t("Leading Tokens", "领跑代币")}
              </h2>
            </div>
            <a
              href="#markets-title"
              className="text-xs font-mono font-semibold text-[#0B0D12] hover:underline underline-offset-4"
            >
              {t("View full board →", "查看完整榜单 →")}
            </a>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {leadingTokens.map((tk, idx) => {
              const isKing = idx === 0;
              return (
                <div
                  key={tk.address}
                  className="banknote-card relative rounded-xl p-5 overflow-hidden flex flex-col justify-between gap-4"
                >
                  {/* Subtle corner guilloché rosette watermark */}
                  <svg
                    viewBox="0 0 120 120"
                    aria-hidden
                    className="pointer-events-none absolute -right-7 -bottom-7 w-28 h-28 opacity-[0.07] text-[#0B0D12]"
                  >
                    <g fill="none" stroke="currentColor" strokeWidth="1">
                      <circle cx="60" cy="60" r="52" />
                      <ellipse cx="60" cy="60" rx="52" ry="20" />
                      <ellipse cx="60" cy="60" rx="52" ry="20" transform="rotate(60 60 60)" />
                      <ellipse cx="60" cy="60" rx="52" ry="20" transform="rotate(120 60 60)" />
                    </g>
                  </svg>

                  <div className="relative z-10 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-serif text-lg text-[#0B0D12]">
                        <span>№ {idx + 1}</span>
                        {isKing && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-sm bg-amber-50 border border-amber-200 text-[10px] font-sans font-bold uppercase tracking-wider text-amber-800">
                            <Crown className="w-3 h-3 text-amber-600" />
                            {t("King", "榜首")}
                          </span>
                        )}
                      </span>
                      <span className="text-[11px] font-mono text-[#4A5266]">
                        /{getPairTicker(tk.anchorSymbol)}
                      </span>
                    </div>

                    <Link
                      to={`/tokens/${tk.address}`}
                      className="flex items-center gap-3 group"
                    >
                      <TokenAvatar symbol={tk.symbol} imageURI={tk.imageURI} size="md" />
                      <div className="min-w-0">
                        <div className="font-serif text-xl text-[#0B0D12] group-hover:text-[#0F5C43] truncate transition">
                          ${tk.symbol}
                        </div>
                        <div className="text-xs text-[#4A5266] truncate">{tk.name}</div>
                      </div>
                    </Link>

                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#E2EBE5] font-mono text-xs">
                      <div>
                        <div className="text-[10px] text-[#4A5266] uppercase">{t("MCAP", "市值")}</div>
                        <div className="font-bold text-[#0B0D12]">{formatUsd(tk.fdvUsd)}</div>
                      </div>
                      <div>
                        <div className="text-[10px] text-[#4A5266] uppercase">{t("24h Vol", "24h 成交")}</div>
                        <div className="font-bold text-[#0F5C43]">{formatUsd(tk.volume24hUsd)}</div>
                      </div>
                      <div className="text-right">
                        <div className="text-[10px] text-[#4A5266] uppercase">{t("Burned", "已销毁")}</div>
                        <div className="font-bold text-orange-600">{fmtCompact(tk.totalTokensBurned)}</div>
                      </div>
                    </div>
                  </div>

                  <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 pt-1">
                    {isKing && kingToken && kingToken.anchorSymbol === "ETH" ? (
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <Zap className="w-3.5 h-3.5 text-[#0F5C43]" />
                        {["0.01", "0.05"].map((amt) => (
                          <button
                            key={amt}
                            type="button"
                            disabled={quickBusy !== null}
                            onClick={() => handleQuickBuyEth(amt)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-[11px] font-mono font-bold text-[#0B0D12] transition disabled:opacity-50"
                          >
                            {quickBusy === amt && <Loader2 className="w-3 h-3 animate-spin" />}
                            {amt} ETH
                          </button>
                        ))}
                      </div>
                    ) : (
                      <span className="text-[11px] font-mono text-[#4A5266]">
                        {tk.tradeCount} {t("trades", "笔交易")}
                      </span>
                    )}
                    <Link
                      to={`/tokens/${tk.address}`}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-[#0B0D12] text-[#FFFFFF] text-xs font-semibold hover:bg-[#082C21] transition"
                    >
                      {t("Trade", "交易")}
                      <ArrowRight className="w-3 h-3" />
                    </Link>
                  </div>
                  {isKing && quickMsg && (
                    <div className="relative z-10 text-[11px] font-mono text-[#0F5C43]">{quickMsg}</div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Live On-Chain Buy / Sell Activity Feed */}
      <LiveActivityFeed
        tokens={tokens}
        anchors={anchors}
        explorerUrl={activeChain.blockExplorers.default.url}
      />

      {/* Montra Trending Carousel + Markets Explorer (with Mcap / New / Vol + Pair Tiles) */}
      <TokenExplorer
        tokens={tokens}
        anchors={anchors}
        loading={loading}
        onRefresh={refresh}
        title={t("Markets", "代币市场")}
        explorerUrl={activeChain.blockExplorers.default.url}
        syncUrl
        showTrending
      />
    </main>
  );
}
