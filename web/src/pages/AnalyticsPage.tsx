import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { type Address, formatEther } from "viem";
import {
  Activity,
  ArrowUpRight,
  BarChart3,
  Check,
  Copy,
  Download,
  ExternalLink,
  Flame,
  Layers,
  Lock,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { useWallet } from "../context/WalletContext";
import { useLanguage } from "../context/LanguageContext";
import { useDeployment, useLaunchpadData } from "../hooks/useLaunchpadData";
import { ANCHOR_TOKEN_ABI, MERIDIAN_STAKING_ABI } from "../config/abis";
import { getExplorerUrl } from "../config/chains";
import { TokenAvatar, formatCompact, formatUsd, shortAddr } from "../components/Brand";

const MRDN_ADDR = "0xe7d95AF2A587407fCEfc732c8755c3A693bf37E6" as Address;
const STAKING_ADDR = "0xc2842f9e1a65c846cdb362d55fdb2e65a100577a" as Address;
const DEAD_ADDR = "0x000000000000000000000000000000000000dEaD" as Address;
const V3_FACTORY_ADDR = "0x640887A9ba3A9C53Ed27D0F7e8246A4F933f3424" as Address;
const V3_NFPM_ADDR = "0xC0836E5B058BBE22ae2266e1AC488A1A0fD8DCE8" as Address;

const ERC20_SUPPLY_ABI = [
  {
    type: "function",
    name: "totalSupply",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
] as const;

interface DexPoolMetric {
  tokenAddr: string;
  symbol: string;
  name: string;
  imageURI?: string;
  pairSymbol: string;
  priceUsd: number;
  priceChange24h: number;
  tvlUsd: number;
  vol24hUsd: number;
  txns24h: number;
  fees24hUsd: number;
  fullApr: number;
  pairUrl?: string;
}

function fmtUsdShort(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "$0";
  if (n >= 1_000_000_000) return `$${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(2)}K`;
  if (n >= 1) return `$${n.toFixed(2)}`;
  return `$${n.toFixed(4)}`;
}

export function AnalyticsPage() {
  const { publicClient, selectedChainId } = useWallet();
  const { t } = useLanguage();
  const { deployment } = useDeployment();
  const { tokens, vaults, anchors, loading, refresh } = useLaunchpadData();

  const [mrdnBurned, setMrdnBurned] = useState<number>(0);
  const [mrdnStaked, setMrdnStaked] = useState<number>(0);
  const [mrdnTotalSupply, setMrdnTotalSupply] = useState<number>(1_000_000_000);
  const [dexPools, setDexPools] = useState<DexPoolMetric[]>([]);
  const [loadingLive, setLoadingLive] = useState(false);
  const [copiedAddr, setCopiedAddr] = useState<string | null>(null);
  const [simDailyVol, setSimDailyVol] = useState<number>(1_000_000);

  const loadAnalytics = useCallback(async () => {
    setLoadingLive(true);
    try {
      // 1) Direct on-chain supply & staking reads
      if (publicClient) {
        const [burnedRaw, stakedRaw, supplyRaw] = await Promise.all([
          publicClient
            .readContract({
              address: MRDN_ADDR,
              abi: ANCHOR_TOKEN_ABI,
              functionName: "balanceOf",
              args: [DEAD_ADDR],
            })
            .catch(() => 0n),
          publicClient
            .readContract({
              address: STAKING_ADDR,
              abi: MERIDIAN_STAKING_ABI,
              functionName: "totalStaked",
            })
            .catch(() => 0n),
          publicClient
            .readContract({
              address: MRDN_ADDR,
              abi: ERC20_SUPPLY_ABI,
              functionName: "totalSupply",
            })
            .catch(() => 1_000_000_000n * 10n ** 18n),
        ]);

        const burnedNum = Number(formatEther(burnedRaw as bigint));
        const stakedNum = Number(formatEther(stakedRaw as bigint));
        const supplyNum = Number(formatEther(supplyRaw as bigint)) || 1_000_000_000;
        if (burnedNum > 0) setMrdnBurned(burnedNum);
        if (stakedNum > 0) setMrdnStaked(stakedNum);
        if (supplyNum > 0) setMrdnTotalSupply(supplyNum);
      }

      // 2) Live DexScreener pool liquidity & 24h volume across all MERIDIAN pools
      if (tokens.length > 0) {
        const batch = tokens.slice(0, 30);
        const addrs = batch.map((tk) => tk.address).join(",");
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3200);
        let pairs: any[] = [];
        try {
          const res = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${addrs}`, {
            signal: controller.signal,
          });
          if (res.ok) {
            const json = await res.json();
            if (Array.isArray(json?.pairs)) pairs = json.pairs;
          }
        } catch {
          // fallback to on-chain data below
        } finally {
          clearTimeout(timer);
        }

        const bestByToken = new Map<string, any>();
        for (const p of pairs) {
          if (p?.chainId && p.chainId !== "ink") continue;
          const baseAddr = String(p?.baseToken?.address || "").toLowerCase();
          if (!baseAddr) continue;
          const cur = bestByToken.get(baseAddr);
          const liq = Number(p?.liquidity?.usd || 0);
          const curLiq = Number(cur?.liquidity?.usd || 0);
          if (!cur || liq > curLiq) {
            bestByToken.set(baseAddr, p);
          }
        }

        const rows: DexPoolMetric[] = tokens.map((tk) => {
          const p = bestByToken.get(tk.address.toLowerCase());
          const tvlUsd = Number(p?.liquidity?.usd || 0);
          const vol24hUsd = Number(p?.volume?.h24 || 0) || tk.volume24hUsd || 0;
          const buys = Number(p?.txns?.h24?.buys || 0);
          const sells = Number(p?.txns?.h24?.sells || 0);
          const txns24h = buys + sells;
          const priceUsd = Number(p?.priceUsd || 0) || tk.priceUsd || 0;
          const priceChange24h = Number(p?.priceChange?.h24 || 0);
          const fees24hUsd = vol24hUsd * 0.01;
          const fullApr = tvlUsd > 100 ? ((fees24hUsd * 365) / tvlUsd) * 100 : 0;
          const quoteSym = p?.quoteToken?.symbol || tk.anchorSymbol || "ETH";
          return {
            tokenAddr: tk.address,
            symbol: tk.symbol,
            name: tk.name,
            imageURI: tk.imageURI,
            pairSymbol: `${tk.symbol}/${quoteSym}`,
            priceUsd,
            priceChange24h,
            tvlUsd,
            vol24hUsd,
            txns24h,
            fees24hUsd,
            fullApr,
            pairUrl: p?.url,
          };
        });

        rows.sort((a, b) => b.vol24hUsd - a.vol24hUsd || b.tvlUsd - a.tvlUsd);
        setDexPools(rows);
      }
    } finally {
      setLoadingLive(false);
    }
  }, [publicClient, tokens]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const mrdnToken = useMemo(
    () => tokens.find((tk) => tk.address.toLowerCase() === MRDN_ADDR.toLowerCase()),
    [tokens]
  );

  const mrdnPriceUsd = useMemo(() => {
    const fromDex = dexPools.find((p) => p.tokenAddr.toLowerCase() === MRDN_ADDR.toLowerCase())?.priceUsd;
    return fromDex || mrdnToken?.priceUsd || 0;
  }, [dexPools, mrdnToken]);

  const effectiveBurned = mrdnBurned || mrdnToken?.totalTokensBurned || 0;
  const effectiveStaked = mrdnStaked;
  const circulatingMrdn = Math.max(0, mrdnTotalSupply - effectiveBurned - effectiveStaked);
  const burnedPct = (effectiveBurned / mrdnTotalSupply) * 100;
  const stakedPct = (effectiveStaked / mrdnTotalSupply) * 100;
  const removedPct = burnedPct + stakedPct;
  const circulatingPct = Math.max(0, 100 - removedPct);

  const poolsTvlUsd = useMemo(() => dexPools.reduce((s, p) => s + p.tvlUsd, 0), [dexPools]);
  const stakedTvlUsd = effectiveStaked * mrdnPriceUsd;
  const vaultsTvlUsd = useMemo(() => vaults.reduce((s, v) => s + (v.tvlUsd || 0), 0), [vaults]);
  const totalTvlUsd = poolsTvlUsd + stakedTvlUsd + vaultsTvlUsd;

  const totalVol24hUsd = useMemo(() => dexPools.reduce((s, p) => s + p.vol24hUsd, 0), [dexPools]);
  const totalTxns24h = useMemo(() => dexPools.reduce((s, p) => s + p.txns24h, 0), [dexPools]);
  const totalFees24hUsd = totalVol24hUsd * 0.01;
  const protocolRev24hUsd = totalFees24hUsd * 0.2;
  const creatorBurn24hUsd = totalFees24hUsd * 0.8;
  const annualizedFeesUsd = totalFees24hUsd * 365;
  const annualizedProtocolRevUsd = protocolRev24hUsd * 365;

  const mrdnFdvUsd = mrdnPriceUsd * mrdnTotalSupply;
  const mrdnFloatMcapUsd = mrdnPriceUsd * Math.max(0, mrdnTotalSupply - effectiveBurned);
  const fdvToFeesRatio = annualizedFeesUsd > 100 ? mrdnFdvUsd / annualizedFeesUsd : 0;

  const ecosystemTokensBurned = useMemo(
    () => tokens.reduce((s, tk) => s + (tk.totalTokensBurned || 0), 0),
    [tokens]
  );

  // Simulator calculations (1% V4 fee tier, 20% protocol / 80% creator + burn)
  const simDailyFees = simDailyVol * 0.01;
  const simAnnualFees = simDailyFees * 365;
  const simAnnualProtocolRev = simAnnualFees * 0.2;
  const simAnnualCreatorBurn = simAnnualFees * 0.8;

  const copyAddress = (addr: string) => {
    navigator.clipboard.writeText(addr).catch(() => {});
    setCopiedAddr(addr);
    setTimeout(() => setCopiedAddr(null), 1500);
  };

  const downloadSnapshotJson = () => {
    const payload = {
      protocol: "MERIDIAN",
      network: "Ink Mainnet (Chain ID 57073)",
      timestamp: new Date().toISOString(),
      url: "https://meridianx.fun/analytics",
      tvl: {
        totalUsd: Number(totalTvlUsd.toFixed(2)),
        v3PoolsUsd: Number(poolsTvlUsd.toFixed(2)),
        stakedMrdnUsd: Number(stakedTvlUsd.toFixed(2)),
        vaultsUsd: Number(vaultsTvlUsd.toFixed(2)),
      },
      volumeAndRevenue: {
        volume24hUsd: Number(totalVol24hUsd.toFixed(2)),
        txns24h: totalTxns24h,
        lpFees24hUsd: Number(totalFees24hUsd.toFixed(2)),
        protocolRevenue24hUsd: Number(protocolRev24hUsd.toFixed(2)),
        annualizedFeesUsd: Number(annualizedFeesUsd.toFixed(2)),
        annualizedProtocolRevenueUsd: Number(annualizedProtocolRevUsd.toFixed(2)),
      },
      mrdnTokenomics: {
        address: MRDN_ADDR,
        priceUsd: mrdnPriceUsd,
        fdvUsd: Number(mrdnFdvUsd.toFixed(2)),
        totalSupply: mrdnTotalSupply,
        burnedAmount: Number(effectiveBurned.toFixed(2)),
        burnedPct: Number(burnedPct.toFixed(2)),
        stakedAmount: Number(effectiveStaked.toFixed(2)),
        stakedPct: Number(stakedPct.toFixed(2)),
        circulatingAmount: Number(circulatingMrdn.toFixed(2)),
        supplyRemovedPct: Number(removedPct.toFixed(2)),
      },
      ecosystem: {
        poolsLaunched: tokens.length,
        verifiedAnchors: anchors.length,
        ecosystemTokensBurned: Number(ecosystemTokensBurned.toFixed(2)),
      },
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `meridian-protocol-analytics-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const shareOnXUrl = `https://x.com/intent/tweet?text=${encodeURIComponent(
    `MERIDIAN Protocol Analytics on @inkonchain (100% On-Chain):\n\n• Total TVL: ${fmtUsdShort(totalTvlUsd)}\n• 24h DEX Volume: ${fmtUsdShort(totalVol24hUsd)} (${fmtUsdShort(annualizedFeesUsd)}/yr fee run-rate)\n• $MRDN Supply Removed: ${removedPct.toFixed(2)}% (${formatCompact(effectiveBurned)} burned + ${formatCompact(effectiveStaked)} staked)\n• ${tokens.length} live Uniswap V4 pools & ${anchors.length} verified pairs\n\nLive dashboard: https://meridianx.fun/analytics`
  )}`;

  const contractsList = [
    {
      name: "MeridianV3Factory",
      role: t("Permissionless V4 Launchpad (80/20 Fee Split)", "无许可 V4 发射工厂 (80/20 手续费分成)"),
      addr: deployment?.deepFactory || "0x7c504193ce1aC4Ae4C54187CB7ce526c135c88bc",
    },
    {
      name: "$MRDN Token",
      role: t("Ecosystem Governance & Staking Asset (1B Fixed Supply)", "生态核心与质押代币 (10亿固定总量)"),
      addr: MRDN_ADDR,
    },
    {
      name: "MeridianStaking",
      role: t("Zero-Lock Dual WETH + $MRDN Staking (3× S1 Points)", "无锁仓 WETH+$MRDN 双重收益质押 (3×积分)"),
      addr: STAKING_ADDR,
    },
    {
      name: "MeridianX VaultFactory",
      role: t("Leveraged xStock & Crypto Vaults", "xStocks 与加密资产杠杆金库"),
      addr: deployment?.deepXVaultFactory || "0x8cee3b0e8B58A4A60080747D8b6a15c1D8E348fA",
    },
    {
      name: "Uniswap V4 Factory (Ink)",
      role: t("Native Concentrated Liquidity Pools", "Ink 原生集中流动性池"),
      addr: V3_FACTORY_ADDR,
    },
    {
      name: "Uniswap V4 Position Manager",
      role: t("Non-Custodial LP NFT Custody", "非托管 LP NFT 仓位管理"),
      addr: V3_NFPM_ADDR,
    },
    {
      name: "Permanent Burn Sink",
      role: t("Irreversible Supply Burn Address", "永久销毁黑洞地址"),
      addr: DEAD_ADDR,
    },
  ];

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      {/* Institutional Hero Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-semibold">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            {t("Ink Mainnet · 100% On-Chain Verified", "Ink 主网 · 100% 链上可验证")}
          </div>
          <h1 className="font-serif text-3xl sm:text-4xl text-[#0B0D12] tracking-tight">
            {t("Protocol Analytics & Revenue", "协议数据看板与收入统计")}
          </h1>
          <p className="text-sm text-[#525866] max-w-2xl">
            {t(
              "Real-time TVL, Uniswap V4 volume, protocol fee run-rate, $MRDN supply deflation, and verified smart-contract architecture on Ink Mainnet.",
              "实时追踪 Ink 主网上的总锁仓价值 (TVL)、Uniswap V4 交易量、协议费用年化、$MRDN 通缩销毁及已验证智能合约。"
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              refresh();
              loadAnalytics();
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white border border-[#E2E4EA] hover:border-[#0B0D12]/30 text-xs font-semibold text-[#0B0D12] transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading || loadingLive ? "animate-spin" : ""}`} />
            {t("Refresh", "刷新")}
          </button>
          <button
            type="button"
            onClick={downloadSnapshotJson}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white border border-[#E2E4EA] hover:border-[#0B0D12]/30 text-xs font-semibold text-[#0B0D12] transition"
          >
            <Download className="w-3.5 h-3.5" />
            {t("Export JSON", "导出数据")}
          </button>
          <a
            href={shareOnXUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#0B0D12] hover:bg-[#1F2430] text-white text-xs font-semibold transition"
          >
            <ArrowUpRight className="w-3.5 h-3.5 text-emerald-400" />
            {t("Share on X", "分享到 X")}
          </a>
        </div>
      </div>

      {/* Top 5 Institutional KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="rounded-2xl bg-white border border-[#E6E7EC] p-4 space-y-1">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
            <span>{t("Total TVL", "总锁仓 TVL")}</span>
            <Layers className="w-3.5 h-3.5 text-emerald-600" />
          </div>
          <div className="font-mono text-xl sm:text-2xl font-bold text-[#0B0D12]">
            {fmtUsdShort(totalTvlUsd)}
          </div>
          <div className="text-[11px] text-[#6B7280]">
            LP {fmtUsdShort(poolsTvlUsd)} · Stake {fmtUsdShort(stakedTvlUsd)}
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-[#E6E7EC] p-4 space-y-1">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
            <span>{t("24h Volume", "24h 交易量")}</span>
            <Activity className="w-3.5 h-3.5 text-violet-600" />
          </div>
          <div className="font-mono text-xl sm:text-2xl font-bold text-[#0B0D12]">
            {fmtUsdShort(totalVol24hUsd)}
          </div>
          <div className="text-[11px] text-[#6B7280]">
            {totalTxns24h > 0 ? `${totalTxns24h.toLocaleString()} swaps / 24h` : `${tokens.length} active V4 pools`}
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-[#E6E7EC] p-4 space-y-1">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
            <span>{t("Annualized Fees", "年化协议费用")}</span>
            <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
          </div>
          <div className="font-mono text-xl sm:text-2xl font-bold text-emerald-700">
            {fmtUsdShort(annualizedFeesUsd)}
          </div>
          <div className="text-[11px] text-[#6B7280]">
            24h: {fmtUsdShort(totalFees24hUsd)} · 20% rev {fmtUsdShort(annualizedProtocolRevUsd)}/yr
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-[#E6E7EC] p-4 space-y-1">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
            <span>{t("$MRDN Removed", "$MRDN 通缩锁仓")}</span>
            <Flame className="w-3.5 h-3.5 text-orange-500" />
          </div>
          <div className="font-mono text-xl sm:text-2xl font-bold text-[#0B0D12]">
            {removedPct.toFixed(2)}%
          </div>
          <div className="text-[11px] text-[#6B7280]">
            {burnedPct.toFixed(2)}% burned · {stakedPct.toFixed(2)}% staked
          </div>
        </div>

        <div className="col-span-2 lg:col-span-1 rounded-2xl bg-white border border-[#E6E7EC] p-4 space-y-1">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
            <span>{t("Ecosystem", "生态规模")}</span>
            <BarChart3 className="w-3.5 h-3.5 text-[#0B0D12]" />
          </div>
          <div className="font-mono text-xl sm:text-2xl font-bold text-[#0B0D12]">
            {tokens.length} {t("Pools", "池子")}
          </div>
          <div className="text-[11px] text-[#6B7280]">
            {formatCompact(ecosystemTokensBurned)} burned · {anchors.length} pairs
          </div>
        </div>
      </div>

      {/* $MRDN Supply Deflation & Valuation + Revenue Simulator */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: $MRDN Supply & Valuation */}
        <div className="lg:col-span-7 rounded-3xl bg-white border border-[#E6E7EC] p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-serif text-2xl text-[#0B0D12]">
                {t("$MRDN Supply & Valuation", "$MRDN 供给通缩与估值")}
              </h2>
              <p className="text-xs text-[#6B7280]">
                {t(
                  "Fixed 1,000,000,000 supply · zero mint function · continuous auto-burn from every swap",
                  "10 亿固定总量 · 无增发权限 · 每笔交易自动触发链上回购销毁"
                )}
              </p>
            </div>
            <Link
              to={`/tokens/${MRDN_ADDR}`}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#F3F4F6] hover:bg-[#E5E7EB] text-xs font-semibold text-[#0B0D12] transition"
            >
              {t("Trade $MRDN", "交易 $MRDN")}
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {/* Stacked Supply Bar */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span className="text-[#0B0D12]">
                {t("Out of Circulation:", "已退出流通:")}{" "}
                <span className="text-emerald-700 font-mono">{removedPct.toFixed(2)}%</span>
              </span>
              <span className="text-[#6B7280] font-mono">
                {formatCompact(effectiveBurned + effectiveStaked)} / 1.00B $MRDN
              </span>
            </div>
            <div className="w-full h-3.5 rounded-full bg-[#F3F4F6] overflow-hidden flex">
              <div
                style={{ width: `${Math.max(1.5, burnedPct)}%` }}
                className="bg-orange-500 h-full transition-all"
                title={`Burned: ${burnedPct.toFixed(2)}%`}
              />
              <div
                style={{ width: `${Math.max(1.5, stakedPct)}%` }}
                className="bg-emerald-600 h-full transition-all"
                title={`Staked: ${stakedPct.toFixed(2)}%`}
              />
              <div
                style={{ width: `${circulatingPct}%` }}
                className="bg-[#D1D5DB] h-full transition-all"
                title={`Circulating: ${circulatingPct.toFixed(2)}%`}
              />
            </div>
            <div className="flex flex-wrap items-center gap-4 text-[11px] text-[#525866]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-orange-500" />
                {t("Permanently Burned", "永久销毁")}: <b>{burnedPct.toFixed(2)}%</b>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-600" />
                {t("Staked (3× S1)", "已质押 (3×积分)")}: <b>{stakedPct.toFixed(2)}%</b>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#D1D5DB]" />
                {t("Liquid Float", "自由流通")}: <b>{circulatingPct.toFixed(2)}%</b>
              </span>
            </div>
          </div>

          {/* 3 Supply Breakdown Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-2xl bg-[#FAFAF8] border border-[#ECEEF2] p-3.5 space-y-1">
              <div className="text-[11px] font-semibold text-orange-600 flex items-center gap-1">
                <Flame className="w-3.5 h-3.5" />
                {t("Burned Forever", "永久销毁")}
              </div>
              <div className="font-mono text-base font-bold text-[#0B0D12]">
                {formatCompact(effectiveBurned)}
              </div>
              <div className="text-[11px] text-[#6B7280] font-mono">
                {fmtUsdShort(effectiveBurned * mrdnPriceUsd)} · {burnedPct.toFixed(2)}%
              </div>
            </div>

            <div className="rounded-2xl bg-[#FAFAF8] border border-[#ECEEF2] p-3.5 space-y-1">
              <div className="text-[11px] font-semibold text-emerald-700 flex items-center gap-1">
                <Lock className="w-3.5 h-3.5" />
                {t("Staked Pool", "质押池锁仓")}
              </div>
              <div className="font-mono text-base font-bold text-[#0B0D12]">
                {formatCompact(effectiveStaked)}
              </div>
              <div className="text-[11px] text-[#6B7280] font-mono">
                {fmtUsdShort(stakedTvlUsd)} · {stakedPct.toFixed(2)}%
              </div>
            </div>

            <div className="rounded-2xl bg-[#FAFAF8] border border-[#ECEEF2] p-3.5 space-y-1">
              <div className="text-[11px] font-semibold text-[#525866] flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5" />
                {t("Valuation Multiple", "估值倍数")}
              </div>
              <div className="font-mono text-base font-bold text-[#0B0D12]">
                {fdvToFeesRatio > 0 ? `${fdvToFeesRatio.toFixed(2)}×` : "—"}
              </div>
              <div className="text-[11px] text-[#6B7280]">
                FDV {fmtUsdShort(mrdnFdvUsd)} · Float {fmtUsdShort(mrdnFloatMcapUsd)}
              </div>
            </div>
          </div>

          {/* Protocol Fee Architecture Strip */}
          <div className="rounded-2xl bg-[#0B0D12] text-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="text-[11px] uppercase tracking-wider text-emerald-400 font-semibold">
                {t("On-Chain Value Accrual", "链上价值捕获机制")}
              </div>
              <div className="text-xs text-white/80">
                {t(
                  "1% V4 Swap Fee → 80% Creator/Community + Permanent Token Burn · 20% Protocol Treasury",
                  "1% V4 交易手续费 → 80% 归创建者/社区并永久销毁代币 · 20% 归协议金库"
                )}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Link
                to="/burn"
                className="px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-xs font-semibold transition"
              >
                {t("Burn Live", "销毁记录")}
              </Link>
              <Link
                to="/stake"
                className="px-3 py-1.5 rounded-full bg-emerald-500 hover:bg-emerald-400 text-[#0B0D12] text-xs font-semibold transition"
              >
                {t("Stake 3×", "质押 3×")}
              </Link>
            </div>
          </div>
        </div>

        {/* Right: Interactive Investor Revenue & Flywheel Simulator */}
        <div className="lg:col-span-5 rounded-3xl bg-white border border-[#E6E7EC] p-5 sm:p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-violet-50 border border-violet-200 text-violet-700 text-[11px] font-semibold">
              <TrendingUp className="w-3 h-3" />
              {t("Protocol Revenue Model", "协议收入模型模拟器")}
            </div>
            <h2 className="font-serif text-2xl text-[#0B0D12]">
              {t("Fee & Flywheel Simulator", "交易量与收入测算")}
            </h2>
            <p className="text-xs text-[#6B7280]">
              {t(
                "Model MERIDIAN's annualized on-chain fee generation across all 1% Uniswap V4 pools as Ink volume scales.",
                "模拟随着 Ink 生态交易量增长，MERIDIAN 全网 1% V4 流动池的年化手续费与金库收入规模。"
              )}
            </p>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#525866]">
                {t("Daily Ecosystem Volume", "假设日交易量")}
              </span>
              <span className="font-mono text-lg font-bold text-[#0B0D12]">
                {fmtUsdShort(simDailyVol)} / day
              </span>
            </div>
            <input
              type="range"
              min={50_000}
              max={25_000_000}
              step={50_000}
              value={simDailyVol}
              onChange={(e) => setSimDailyVol(Number(e.target.value))}
              className="w-full accent-[#059669] cursor-pointer"
            />
            <div className="flex flex-wrap gap-1.5">
              {[100_000, 500_000, 1_000_000, 5_000_000, 15_000_000].map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setSimDailyVol(v)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-mono font-semibold border transition ${
                    simDailyVol === v
                      ? "bg-[#0B0D12] text-white border-[#0B0D12]"
                      : "bg-[#FAFAF8] text-[#525866] border-[#E2E4EA] hover:border-[#0B0D12]/30"
                  }`}
                >
                  {fmtUsdShort(v)}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-2xl bg-[#FAFAF8] border border-[#ECEEF2] p-3">
              <div className="text-[11px] text-[#6B7280]">{t("Annual Total Fees (1%)", "年化总手续费 (1%)")}</div>
              <div className="font-mono text-lg font-bold text-[#0B0D12]">{fmtUsdShort(simAnnualFees)}</div>
            </div>
            <div className="rounded-2xl bg-emerald-50/70 border border-emerald-200 p-3">
              <div className="text-[11px] text-emerald-800">{t("Protocol Treasury (20%)", "协议金库年收入 (20%)")}</div>
              <div className="font-mono text-lg font-bold text-emerald-700">{fmtUsdShort(simAnnualProtocolRev)}</div>
            </div>
            <div className="rounded-2xl bg-[#FAFAF8] border border-[#ECEEF2] p-3">
              <div className="text-[11px] text-[#6B7280]">{t("Creator & Burn (80%)", "创建者与销毁 (80%)")}</div>
              <div className="font-mono text-base font-bold text-[#0B0D12]">{fmtUsdShort(simAnnualCreatorBurn)}</div>
            </div>
            <div className="rounded-2xl bg-[#FAFAF8] border border-[#ECEEF2] p-3">
              <div className="text-[11px] text-[#6B7280]">{t("Daily Fee Flow", "每日手续费流入")}</div>
              <div className="font-mono text-base font-bold text-[#0B0D12]">{fmtUsdShort(simDailyFees)}</div>
            </div>
          </div>

          <div className="text-[11px] text-[#6B7280]">
            {t(
              "Live 24h baseline today:",
              "当前真实 24h 基准:"
            )}{" "}
            <span className="font-mono font-semibold text-[#0B0D12]">
              {fmtUsdShort(totalVol24hUsd)} vol → {fmtUsdShort(totalFees24hUsd)}/day ({fmtUsdShort(protocolRev24hUsd)} protocol rev)
            </span>
          </div>
        </div>
      </div>

      {/* Top MERIDIAN Pools by Volume & Liquidity */}
      <div className="rounded-3xl bg-white border border-[#E6E7EC] overflow-hidden">
        <div className="p-5 sm:p-6 border-b border-[#ECEEF2] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-serif text-2xl text-[#0B0D12]">
              {t("Top On-Chain Markets (Uniswap V4)", "链上核心流动池排行 (Uniswap V4)")}
            </h2>
            <p className="text-xs text-[#6B7280]">
              {t(
                "Live liquidity, 24h volume, 1% fee revenue, and full-range LP APR indexed directly from Ink Mainnet.",
                "直接索引自 Ink 主网的实时流动性、24小时交易量、1% 手续费收入与全区间 LP 年化。"
              )}
            </p>
          </div>
          <Link
            to="/pools"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#0B0D12] hover:bg-[#1F2430] text-white text-xs font-semibold transition self-start sm:self-auto"
          >
            {t("Add Liquidity (LP)", "提供流动性 (LP)")}
            <ArrowUpRight className="w-3.5 h-3.5 text-emerald-400" />
          </Link>
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#ECEEF2] text-[11px] uppercase tracking-wider text-[#6B7280] bg-[#FAFAF8]">
                <th className="py-3 px-5 font-semibold">#</th>
                <th className="py-3 px-4 font-semibold">{t("Pool", "交易对")}</th>
                <th className="py-3 px-4 font-semibold text-right">{t("Price", "价格")}</th>
                <th className="py-3 px-4 font-semibold text-right">{t("Liquidity (TVL)", "流动性 TVL")}</th>
                <th className="py-3 px-4 font-semibold text-right">{t("24h Volume", "24h 交易量")}</th>
                <th className="py-3 px-4 font-semibold text-right">{t("24h Fees", "24h 手续费")}</th>
                <th className="py-3 px-4 font-semibold text-right">{t("Est. Full APR", "预估全区间 APR")}</th>
                <th className="py-3 px-5 font-semibold text-right">{t("Action", "操作")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F2F6] text-sm">
              {dexPools.slice(0, 10).map((p, idx) => (
                <tr key={p.tokenAddr} className="hover:bg-[#FAFAF8] transition">
                  <td className="py-3.5 px-5 font-mono text-xs text-[#6B7280]">{idx + 1}</td>
                  <td className="py-3.5 px-4">
                    <Link to={`/tokens/${p.tokenAddr}`} className="flex items-center gap-2.5 group">
                      <TokenAvatar symbol={p.symbol} imageURI={p.imageURI} size="sm" />
                      <div>
                        <div className="font-semibold text-[#0B0D12] group-hover:text-emerald-700 transition">
                          {p.pairSymbol}
                        </div>
                        <div className="text-[11px] text-[#6B7280]">{p.name}</div>
                      </div>
                    </Link>
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono text-xs">
                    <div className="font-semibold text-[#0B0D12]">{formatUsd(p.priceUsd)}</div>
                    {p.priceChange24h !== 0 && (
                      <div className={p.priceChange24h >= 0 ? "text-emerald-600" : "text-rose-600"}>
                        {p.priceChange24h >= 0 ? "+" : ""}
                        {p.priceChange24h.toFixed(1)}%
                      </div>
                    )}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono text-xs font-semibold text-[#0B0D12]">
                    {fmtUsdShort(p.tvlUsd)}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono text-xs font-semibold text-[#0B0D12]">
                    {fmtUsdShort(p.vol24hUsd)}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono text-xs text-emerald-700 font-semibold">
                    {fmtUsdShort(p.fees24hUsd)}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono text-xs font-bold text-emerald-700">
                    {p.fullApr > 0 ? `${Math.min(9999, Math.round(p.fullApr)).toLocaleString()}%` : "—"}
                  </td>
                  <td className="py-3.5 px-5 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <Link
                        to={`/tokens/${p.tokenAddr}`}
                        className="px-2.5 py-1 rounded-full bg-[#F3F4F6] hover:bg-[#0B0D12] hover:text-white text-[11px] font-semibold text-[#0B0D12] transition"
                      >
                        {t("Trade", "交易")}
                      </Link>
                      <Link
                        to="/pools"
                        className="px-2.5 py-1 rounded-full bg-emerald-50 hover:bg-emerald-600 hover:text-white text-[11px] font-semibold text-emerald-700 transition"
                      >
                        LP
                      </Link>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Mobile Cards */}
        <div className="md:hidden divide-y divide-[#ECEEF2]">
          {dexPools.slice(0, 8).map((p, idx) => (
            <div key={p.tokenAddr} className="p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <Link to={`/tokens/${p.tokenAddr}`} className="flex items-center gap-2.5 min-w-0">
                  <span className="font-mono text-xs text-[#6B7280] w-4">{idx + 1}</span>
                  <TokenAvatar symbol={p.symbol} imageURI={p.imageURI} size="sm" />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#0B0D12] truncate">{p.pairSymbol}</div>
                    <div className="text-[11px] text-[#6B7280] font-mono">{formatUsd(p.priceUsd)}</div>
                  </div>
                </Link>
                <Link
                  to={`/tokens/${p.tokenAddr}`}
                  className="px-3 py-1 rounded-full bg-[#0B0D12] text-white text-[11px] font-semibold shrink-0"
                >
                  {t("Trade", "交易")}
                </Link>
              </div>
              <div className="grid grid-cols-3 gap-2 text-[11px]">
                <div className="rounded-xl bg-[#FAFAF8] p-2">
                  <div className="text-[#6B7280]">TVL</div>
                  <div className="font-mono font-semibold text-[#0B0D12]">{fmtUsdShort(p.tvlUsd)}</div>
                </div>
                <div className="rounded-xl bg-[#FAFAF8] p-2">
                  <div className="text-[#6B7280]">24h Vol</div>
                  <div className="font-mono font-semibold text-[#0B0D12]">{fmtUsdShort(p.vol24hUsd)}</div>
                </div>
                <div className="rounded-xl bg-emerald-50/70 p-2">
                  <div className="text-emerald-800">Full APR</div>
                  <div className="font-mono font-bold text-emerald-700">
                    {p.fullApr > 0 ? `${Math.min(9999, Math.round(p.fullApr)).toLocaleString()}%` : "—"}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Security, Immutability & Verified On-Chain Contracts */}
      <div className="rounded-3xl bg-white border border-[#E6E7EC] p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-serif text-2xl text-[#0B0D12] flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-emerald-600" />
              {t("Security & Verified Contracts", "安全架构与已验证链上合约")}
            </h2>
            <p className="text-xs text-[#6B7280]">
              {t(
                "100% non-custodial, open-source, and independently verifiable on Ink Mainnet Explorer.",
                "100% 非托管、开源，所有合约与交易均可在 Ink 主网区块浏览器独立验证。"
              )}
            </p>
          </div>
          <a
            href="https://github.com/meridianxfun/meridian-protocol"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#FAFAF8] border border-[#E2E4EA] hover:border-[#0B0D12]/30 text-xs font-semibold text-[#0B0D12] transition self-start sm:self-auto"
          >
            GitHub Repository
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>

        {/* Due-Diligence Badges */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {[
            t("100% Non-Custodial", "100% 非托管"),
            t("LP Locked Forever", "LP 永久锁定"),
            t("Zero Mint Backdoor", "零增发后门"),
            t("Open-Source MIT", "开源代码"),
            t("DexScreener Native", "原生 DexScreener"),
            t("On-Chain 80/20 Split", "链上 80/20 分成"),
          ].map((badge) => (
            <div
              key={badge}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50/70 border border-emerald-200/80 text-[11px] font-semibold text-emerald-800"
            >
              <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span className="truncate">{badge}</span>
            </div>
          ))}
        </div>

        {/* Contract Registry */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {contractsList.map((c) => (
            <div
              key={c.name}
              className="rounded-2xl bg-[#FAFAF8] border border-[#ECEEF2] p-3.5 flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#0B0D12]">{c.name}</div>
                <div className="text-[11px] text-[#6B7280] truncate">{c.role}</div>
                <div className="font-mono text-[11px] text-[#525866] mt-0.5">{shortAddr(c.addr)}</div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => copyAddress(c.addr)}
                  className="p-2 rounded-xl bg-white border border-[#E2E4EA] hover:border-[#0B0D12]/30 text-[#525866] hover:text-[#0B0D12] transition"
                  title="Copy address"
                >
                  {copiedAddr === c.addr ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
                <a
                  href={getExplorerUrl(selectedChainId, "address", c.addr)}
                  target="_blank"
                  rel="noreferrer"
                  className="p-2 rounded-xl bg-white border border-[#E2E4EA] hover:border-[#0B0D12]/30 text-[#525866] hover:text-[#0B0D12] transition"
                  title="View on Ink Explorer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
