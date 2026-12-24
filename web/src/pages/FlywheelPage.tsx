import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { type Address, formatEther } from "viem";
import {
  ArrowDown,
  ArrowUpRight,
  ExternalLink,
  Flame,
  Lock,
  RefreshCw,
  Sparkles,
  Users,
} from "lucide-react";
import { useWallet } from "../context/WalletContext";
import { useLanguage } from "../context/LanguageContext";
import { useLaunchpadData } from "../hooks/useLaunchpadData";
import { ANCHOR_TOKEN_ABI, MERIDIAN_STAKING_ABI } from "../config/abis";
import { formatCompact, shortAddr } from "../components/Brand";
import { AutonomousBuybackPanel } from "../components/AutonomousBuybackPanel";

const MRDN_ADDR = "0xe7d95AF2A587407fCEfc732c8755c3A693bf37E6" as Address;
const STAKING_ADDR = "0xc2842f9e1a65c846cdb362d55fdb2e65a100577a" as Address;
const DEAD_ADDR = "0x000000000000000000000000000000000000dEaD" as Address;
const FACTORY_ADDR = "0x7c504193ce1aC4Ae4C54187CB7ce526c135c88bc".toLowerCase();
const DEV_ADDR = "0xDbd24cDeDc947B820b23ac47BD7B66A81C2Bf171".toLowerCase();

interface OnChainTransferRow {
  txHash: string;
  from: string;
  amount: number;
  timestamp: string;
  label: string;
}

function fmtUsdShort(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "$0";
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(2)}K`;
  if (n >= 1) return `$${n.toFixed(2)}`;
  return `$${n.toFixed(4)}`;
}

function timeAgo(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return "recently";
  const sec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (sec < 60) return `${sec}s ago`;
  if (sec < 3600) return `${Math.floor(sec / 60)}m ago`;
  if (sec < 86400) return `${Math.floor(sec / 3600)}h ago`;
  return `${Math.floor(sec / 86400)}d ago`;
}

export function FlywheelPage() {
  const { publicClient } = useWallet();
  const { t } = useLanguage();
  const { tokens, anchors, refresh } = useLaunchpadData();

  const [mrdnBurned, setMrdnBurned] = useState<number>(0);
  const [mrdnStaked, setMrdnStaked] = useState<number>(0);
  const [vol24hUsd, setVol24hUsd] = useState<number>(0);
  const [mrdnDexPrice, setMrdnDexPrice] = useState<number>(0);
  const [burnTxs, setBurnTxs] = useState<OnChainTransferRow[]>([]);
  const [stakeTxs, setStakeTxs] = useState<OnChainTransferRow[]>([]);
  const [loading, setLoading] = useState(false);

  // Interactive "Run the numbers" calculator state
  const [simVolumeEth, setSimVolumeEth] = useState<number>(100);
  const [simCreatorSplitPct, setSimCreatorSplitPct] = useState<number>(80);

  const ethPriceUsd = useMemo(
    () => anchors.find((a) => a.symbol === "ETH")?.priceUsd || 2500,
    [anchors]
  );

  const mrdnToken = useMemo(
    () => tokens.find((tk) => tk.address.toLowerCase() === MRDN_ADDR.toLowerCase()),
    [tokens]
  );

  const mrdnPriceUsd = mrdnDexPrice || mrdnToken?.priceUsd || 0;

  const loadFlywheel = useCallback(async () => {
    setLoading(true);
    try {
      // 1) Direct Ink RPC reads for exact burned & staked $MRDN
      if (publicClient) {
        const [burnedRaw, stakedRaw] = await Promise.all([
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
        ]);
        const b = Number(formatEther(burnedRaw as bigint));
        const s = Number(formatEther(stakedRaw as bigint));
        if (b > 0) setMrdnBurned(b);
        if (s > 0) setMrdnStaked(s);
      }

      // 2) DexScreener live 24h volume across top MERIDIAN tokens
      if (tokens.length > 0) {
        const addrs = tokens.slice(0, 30).map((tk) => tk.address).join(",");
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3000);
        try {
          const res = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${addrs}`, {
            signal: controller.signal,
          });
          if (res.ok) {
            const json = await res.json();
            const pairs: any[] = Array.isArray(json?.pairs) ? json.pairs : [];
            const best = new Map<string, any>();
            for (const p of pairs) {
              if (p?.chainId && p.chainId !== "ink") continue;
              const base = String(p?.baseToken?.address || "").toLowerCase();
              if (!base) continue;
              const cur = best.get(base);
              if (!cur || Number(p?.liquidity?.usd || 0) > Number(cur?.liquidity?.usd || 0)) {
                best.set(base, p);
              }
            }
            let sumVol = 0;
            for (const [addr, p] of best.entries()) {
              sumVol += Number(p?.volume?.h24 || 0);
              if (addr === MRDN_ADDR.toLowerCase() && Number(p?.priceUsd || 0) > 0) {
                setMrdnDexPrice(Number(p.priceUsd));
              }
            }
            if (sumVol > 0) setVol24hUsd(sumVol);
          }
        } catch {
          // non-blocking
        } finally {
          clearTimeout(timer);
        }
      }

      // 3) Live $MRDN Burn & Stake transactions from Ink Explorer API (Blockscout v2)
      const [burnRes, stakeRes] = await Promise.all([
        fetch(
          `https://explorer.inkonchain.com/api/v2/addresses/${DEAD_ADDR}/token-transfers?token=${MRDN_ADDR}&type=ERC-20`
        )
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
        fetch(
          `https://explorer.inkonchain.com/api/v2/addresses/${STAKING_ADDR}/token-transfers?token=${MRDN_ADDR}&type=ERC-20`
        )
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
      ]);

      if (Array.isArray(burnRes?.items)) {
        const parsedBurns: OnChainTransferRow[] = burnRes.items
          .filter((it: any) => String(it?.to?.hash || "").toLowerCase() === DEAD_ADDR.toLowerCase())
          .slice(0, 12)
          .map((it: any) => {
            const from = String(it?.from?.hash || "");
            const fromLow = from.toLowerCase();
            const rawVal = BigInt(it?.total?.value || "0");
            const amount = Number(formatEther(rawVal));
            const label =
              fromLow === FACTORY_ADDR
                ? "Auto LP Fee Burn"
                : fromLow === DEV_ADDR
                ? "Dev Burn"
                : "Community Burn";
            return {
              txHash: String(it?.transaction_hash || it?.tx_hash || ""),
              from,
              amount,
              timestamp: String(it?.timestamp || ""),
              label,
            };
          })
          .filter((r: OnChainTransferRow) => r.amount > 0 && r.txHash);
        setBurnTxs(parsedBurns);
      }

      if (Array.isArray(stakeRes?.items)) {
        const parsedStakes: OnChainTransferRow[] = stakeRes.items
          .filter((it: any) => String(it?.to?.hash || "").toLowerCase() === STAKING_ADDR.toLowerCase())
          .slice(0, 12)
          .map((it: any) => {
            const from = String(it?.from?.hash || "");
            const rawVal = BigInt(it?.total?.value || "0");
            const amount = Number(formatEther(rawVal));
            return {
              txHash: String(it?.transaction_hash || it?.tx_hash || ""),
              from,
              amount,
              timestamp: String(it?.timestamp || ""),
              label: "Staked · 3× S1",
            };
          })
          .filter((r: OnChainTransferRow) => r.amount > 0 && r.txHash);
        setStakeTxs(parsedStakes);
      }
    } finally {
      setLoading(false);
    }
  }, [publicClient, tokens]);

  useEffect(() => {
    loadFlywheel();
  }, [loadFlywheel]);

  const effectiveBurned = mrdnBurned || mrdnToken?.totalTokensBurned || 0;
  const burnedPct = (effectiveBurned / 1_000_000_000) * 100;
  const stakedPct = (mrdnStaked / 1_000_000_000) * 100;
  const totalRemovedPct = burnedPct + stakedPct;

  const fallbackVol24h = useMemo(
    () => tokens.reduce((s, tk) => s + (tk.volume24hUsd || 0), 0),
    [tokens]
  );
  const liveVol24hUsd = vol24hUsd || fallbackVol24h;
  const fees24hUsd = liveVol24hUsd * 0.01;
  const fees24hEth = ethPriceUsd > 0 ? fees24hUsd / ethPriceUsd : 0;
  const annualizedFeesUsd = fees24hUsd * 365;
  const annualizedFeesEth = fees24hEth * 365;

  const ecoBurnedTotal = useMemo(
    () => tokens.reduce((s, tk) => s + (tk.totalTokensBurned || 0), 0),
    [tokens]
  );

  // Interactive "Run the numbers" math (1% Uniswap V4 pool fee)
  const simTotalFeeEth = simVolumeEth * 0.01;
  const simCreatorEth = simTotalFeeEth * (simCreatorSplitPct / 100);
  const simProtocolEth = simTotalFeeEth * ((100 - simCreatorSplitPct) / 100);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-10">
      {/* Editorial Hero (Volta-inspired Swiss Layout) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-center">
        <div className="lg:col-span-6 space-y-4">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-semibold">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            {t("Ink Mainnet · 100% On-Chain Flywheel", "Ink 主网 · 100% 链上飞轮")}
          </div>
          <h1 className="font-serif text-5xl sm:text-6xl text-[#0B0D12] tracking-tight leading-[1.02]">
            {t("Flywheel", "飞轮机制")}
            <span className="text-emerald-600">.</span>
          </h1>
          <p className="text-sm sm:text-base text-[#525866] leading-relaxed max-w-xl">
            {t(
              "Every trade on MERIDIAN pays a 1% Uniswap V4 fee in its quote asset (ETH, USDC, $BEAST, or xStocks). 80% flows back to creators and permanent token burns, while 20% powers the protocol treasury and $MRDN flywheel.",
              "MERIDIAN 上的每笔交易都会以计价资产 (ETH、USDC、$BEAST 或 xStocks) 支付 1% 的 Uniswap V4 手续费。80% 流向创建者与永久销毁，20% 驱动协议金库与 $MRDN 飞轮。"
            )}
          </p>
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <Link
              to="/burn"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-[#0B0D12] hover:bg-[#1F2430] text-white text-xs font-semibold transition"
            >
              <Flame className="w-3.5 h-3.5 text-orange-400" />
              {t("Trigger Burn", "触发销毁")}
            </Link>
            <Link
              to="/stake"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition"
            >
              <Lock className="w-3.5 h-3.5" />
              {t("Stake $MRDN (3×)", "质押 $MRDN (3×)")}
            </Link>
            <button
              type="button"
              onClick={() => {
                refresh();
                loadFlywheel();
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-full bg-white border border-[#E2E4EA] hover:border-[#0B0D12]/30 text-xs font-semibold text-[#0B0D12] transition"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              {t("Refresh", "刷新")}
            </button>
          </div>
        </div>

        {/* Engraved Architectural Kinetic Flywheel Artwork */}
        <div className="lg:col-span-6">
          <div className="relative w-full aspect-[16/11] rounded-3xl bg-[#FDFBF5] border border-[#E6E7EC] overflow-hidden shadow-sm group">
            <img
              src="/flywheel-hero.webp"
              alt="MERIDIAN Engraved Kinetic Flywheel"
              className="w-full h-full object-cover object-[86%_46%] scale-[1.26] transition-transform duration-700 ease-out group-hover:scale-[1.3]"
              loading="eager"
              decoding="async"
            />
            {/* Soft editorial vignette & emerald energy shimmer */}
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  "linear-gradient(180deg, rgba(253,251,245,0.06) 0%, rgba(253,251,245,0) 55%, rgba(11,13,18,0.28) 100%)",
              }}
            />
            <div className="absolute top-3 left-3 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/92 backdrop-blur-md border border-[#E6E7EC] text-[10px] font-mono font-semibold text-[#0B0D12] shadow-xs">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              1% V4 FEES → BURN + 3× STAKE
            </div>
            <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2 px-3.5 py-2 rounded-2xl bg-[#0B0D12]/90 backdrop-blur-md border border-white/15 text-white shadow-md">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-[11px] font-mono font-bold text-emerald-400">
                  $MRDN
                </span>
                <span className="text-[11px] font-mono text-white/90 truncate">
                  {totalRemovedPct.toFixed(2)}% {t("out of circulation", "已退出流通")}
                </span>
              </div>
              <span className="text-[10px] font-mono text-emerald-300 shrink-0">
                {burnedPct.toFixed(1)}% {t("burn", "销毁")} · {stakedPct.toFixed(1)}% {t("stake", "质押")}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Stacked Editorial Ledger Card: Fees into $MRDN */}
      {/* Autonomous Buyback & Burn Engine (Live on Ink Mainnet) */}
      <AutonomousBuybackPanel />

      <section className="space-y-4">
        <div className="flex items-end justify-between gap-2">
          <h2 className="font-serif text-3xl text-[#0B0D12]">
            {t("Fees into $MRDN", "流入 $MRDN 的费用飞轮")}
          </h2>
          <Link
            to="/analytics"
            className="text-xs font-semibold text-emerald-700 hover:underline inline-flex items-center gap-1"
          >
            {t("Full Analytics", "完整数据看板")}
            <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="rounded-3xl bg-white border border-[#E6E7EC] divide-y divide-[#ECEEF2] overflow-hidden shadow-xs">
          {/* Row 1: Protocol & Pool Fees */}
          <div className="p-5 sm:p-7 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="text-[11px] font-mono font-semibold uppercase tracking-wider text-[#6B7280]">
                {t("ANNUALIZED V4 POOL FEES (1% TIER)", "年化 V4 流动性池手续费 (1% 费率)")}
              </div>
              <div className="flex flex-wrap items-baseline gap-2.5">
                <span className="font-mono text-2xl sm:text-3xl font-bold text-[#0B0D12]">
                  {annualizedFeesEth.toFixed(1)} ETH
                </span>
                <span className="font-mono text-sm sm:text-base font-semibold text-emerald-700">
                  {fmtUsdShort(annualizedFeesUsd)} / yr
                </span>
              </div>
              <div className="text-xs text-[#6B7280]">
                {t("24h live run-rate:", "当前 24h 实时费率:")}{" "}
                <span className="font-mono font-semibold text-[#0B0D12]">
                  {fees24hEth.toFixed(4)} ETH ({fmtUsdShort(fees24hUsd)})
                </span>{" "}
                across {tokens.length} live Ink V4 pools
              </div>
            </div>
            <span className="self-start px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-700 shrink-0">
              {t("80% creator & burn · 20% protocol", "80% 创建者与销毁 · 20% 协议")}
            </span>
          </div>

          {/* Row 2: Staked $MRDN */}
          <div className="p-5 sm:p-7 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-mono font-semibold uppercase tracking-wider text-[#6B7280]">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                {t("$MRDN STAKED IN POOL", "质押池锁仓 $MRDN")}
              </div>
              <div className="flex flex-wrap items-baseline gap-2.5">
                <span className="font-mono text-2xl sm:text-3xl font-bold text-[#0B0D12]">
                  {formatCompact(mrdnStaked)} MRDN
                </span>
                <span className="font-mono text-sm sm:text-base font-semibold text-emerald-700">
                  {fmtUsdShort(mrdnStaked * mrdnPriceUsd)}
                </span>
              </div>
              <div className="text-xs text-[#6B7280]">
                {stakedPct.toFixed(2)}% of total supply · zero lockup · earning dual WETH + $MRDN
              </div>
            </div>
            <Link
              to="/stake"
              className="self-start px-3 py-1 rounded-full bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-[11px] font-semibold text-emerald-700 shrink-0 transition"
            >
              3× Season 1 Points →
            </Link>
          </div>

          {/* Divider with Arrow */}
          <div className="py-2.5 px-5 bg-[#FAFAF8] flex items-center justify-center gap-1.5 text-[11px] font-medium text-[#6B7280]">
            <ArrowDown className="w-3.5 h-3.5 text-emerald-600" />
            {t("Permanently burned to 0x0000…dEaD", "永久销毁至黑洞地址 0x0000…dEaD")}
          </div>

          {/* Row 3: $MRDN Burned */}
          <div className="p-5 sm:p-7 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-mono font-semibold uppercase tracking-wider text-[#6B7280]">
                <span className="w-2 h-2 rounded-full bg-orange-500" />
                {t("$MRDN BURNED FOREVER", "$MRDN 永久销毁量")}
              </div>
              <div className="flex flex-wrap items-baseline gap-2.5">
                <span className="font-mono text-2xl sm:text-3xl font-bold text-[#0B0D12]">
                  {formatCompact(effectiveBurned)} MRDN
                </span>
                <span className="font-mono text-sm sm:text-base font-semibold text-emerald-700">
                  {fmtUsdShort(effectiveBurned * mrdnPriceUsd)}
                </span>
              </div>
              <div className="text-xs text-[#6B7280]">
                <b>{burnedPct.toFixed(2)}%</b> of $MRDN supply burned ·{" "}
                <b>{totalRemovedPct.toFixed(2)}%</b> out of circulation (burned + staked) ·{" "}
                <b>{formatCompact(ecoBurnedTotal)}</b> total ecosystem tokens burned
              </div>
            </div>
            <a
              href={`https://explorer.inkonchain.com/token/${MRDN_ADDR}?tab=holders`}
              target="_blank"
              rel="noreferrer"
              className="self-start inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#FAFAF8] hover:bg-[#F3F4F6] border border-[#E2E4EA] text-[11px] font-semibold text-[#0B0D12] shrink-0 transition"
            >
              Verify 0x…dEaD
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>
      </section>

      {/* 2-Column Live On-Chain Feeds: Latest Burns & Latest Stakes */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Left: Latest $MRDN Burns */}
        <div className="rounded-3xl bg-white border border-[#E6E7EC] overflow-hidden shadow-xs">
          <div className="px-5 py-4 border-b border-[#ECEEF2] flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#0B0D12] flex items-center gap-2">
              <Flame className="w-4 h-4 text-orange-500" />
              {t("Latest $MRDN Burns", "最新 $MRDN 链上销毁")}
            </h3>
            <Link to="/burn" className="text-[11px] font-semibold text-emerald-700 hover:underline">
              {t("Burn Dashboard →", "销毁看板 →")}
            </Link>
          </div>
          <div className="divide-y divide-[#F1F2F6] max-h-[380px] overflow-y-auto">
            {burnTxs.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#6B7280]">
                {loading ? t("Loading on-chain burns…", "加载链上销毁记录…") : t("No burn transfers loaded yet.", "暂无销毁记录。")}
              </div>
            ) : (
              burnTxs.map((tx) => (
                <div
                  key={`${tx.txHash}-${tx.amount}`}
                  className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-[#FAFAF8] transition"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-xs sm:text-sm font-mono font-bold text-[#0B0D12] truncate">
                      {formatCompact(tx.amount)} MRDN{" "}
                      <span className="font-sans font-normal text-[11px] text-[#6B7280]">
                        {tx.label}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#6B7280] flex items-center gap-2">
                      <span>{timeAgo(tx.timestamp)}</span>
                      <a
                        href={`https://explorer.inkonchain.com/tx/${tx.txHash}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-0.5 text-emerald-700 hover:underline font-medium"
                      >
                        burn tx <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    </div>
                  </div>
                  <div className="font-mono text-xs sm:text-sm font-semibold text-emerald-700 shrink-0">
                    {fmtUsdShort(tx.amount * mrdnPriceUsd)}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Right: Latest $MRDN Stakes */}
        <div className="rounded-3xl bg-white border border-[#E6E7EC] overflow-hidden shadow-xs">
          <div className="px-5 py-4 border-b border-[#ECEEF2] flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#0B0D12] flex items-center gap-2">
              <Lock className="w-4 h-4 text-emerald-600" />
              {t("Latest $MRDN Stakes (3×)", "最新 $MRDN 质押 (3× 积分)")}
            </h3>
            <Link to="/stake" className="text-[11px] font-semibold text-emerald-700 hover:underline">
              {t("Stake Now →", "立即质押 →")}
            </Link>
          </div>
          <div className="divide-y divide-[#F1F2F6] max-h-[380px] overflow-y-auto">
            {stakeTxs.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#6B7280]">
                {loading ? t("Loading on-chain stakes…", "加载链上质押记录…") : t("No stake transfers loaded yet.", "暂无质押记录。")}
              </div>
            ) : (
              stakeTxs.map((tx) => (
                <div
                  key={`${tx.txHash}-${tx.amount}`}
                  className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-[#FAFAF8] transition"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-xs sm:text-sm font-mono font-bold text-[#0B0D12] truncate">
                      {formatCompact(tx.amount)} MRDN{" "}
                      <span className="font-sans font-normal text-[11px] text-[#6B7280]">
                        by {shortAddr(tx.from)}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#6B7280] flex items-center gap-2">
                      <span>{timeAgo(tx.timestamp)}</span>
                      <a
                        href={`https://explorer.inkonchain.com/tx/${tx.txHash}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-0.5 text-emerald-700 hover:underline font-medium"
                      >
                        stake tx <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    </div>
                  </div>
                  <div className="font-mono text-xs sm:text-sm font-semibold text-emerald-700 shrink-0">
                    {fmtUsdShort(tx.amount * mrdnPriceUsd)}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </section>

      {/* 3-Column Visual Architecture Diagram (Exact Volta 3-Column Flow) */}
      <section className="rounded-3xl bg-white border border-[#E6E7EC] p-5 sm:p-7 shadow-xs">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Col 1: Every Trade */}
          <div className="rounded-2xl bg-[#FAFAF8] border border-[#ECEEF2] p-5 flex flex-col justify-between gap-6">
            <div className="w-10 h-10 rounded-xl bg-white border border-[#E2E4EA] flex items-center justify-center text-[#0B0D12]">
              <Sparkles className="w-5 h-5 text-emerald-600" />
            </div>
            <div className="space-y-1.5">
              <h3 className="font-serif text-2xl text-[#0B0D12]">
                {t("Every trade", "每一笔交易")}
              </h3>
              <p className="text-xs text-[#525866] leading-relaxed">
                {t(
                  "Buys and sells on any MERIDIAN pool pay the 1% Uniswap V4 fee in its quote asset (ETH, USDC, $BEAST, or xStocks) and token side.",
                  "MERIDIAN 任意流动池的买卖均支付 1% Uniswap V4 手续费（以 ETH、USDC、$BEAST 或 xStocks 计价资产及代币双边收取）。"
                )}
              </p>
            </div>
          </div>

          {/* Col 2: 3-Way Value Loop */}
          <div className="space-y-3 flex flex-col justify-between">
            <div className="rounded-2xl bg-emerald-50/50 border border-emerald-200/80 p-4 space-y-1">
              <div className="flex items-center gap-2 text-xs font-bold text-[#0B0D12]">
                <Users className="w-4 h-4 text-emerald-600" />
                {t("Creator & Community (80%)", "创建者与社区分成 (80%)")}
              </div>
              <p className="text-[11px] text-[#525866]">
                {t("Paid in quote asset (ETH / xStock) directly to the creator or custom split recipients.", "以计价资产 (ETH / xStock) 直接分配给创建者或自定义分成地址。")}
              </p>
            </div>

            <div className="rounded-2xl bg-orange-50/50 border border-orange-200/80 p-4 space-y-1">
              <div className="flex items-center gap-2 text-xs font-bold text-[#0B0D12]">
                <Flame className="w-4 h-4 text-orange-500" />
                {t("Automatic On-Chain Burn", "链上自动永久销毁")}
              </div>
              <p className="text-[11px] text-[#525866]">
                {t("100% of token-side LP fees are sent permanently to 0x0000…dEaD on every fee sweep.", "每次收取手续费时，100% 代币侧 LP 费用永久打入 0x0000…dEaD 销毁。")}
              </p>
            </div>

            <div className="rounded-2xl bg-emerald-50/50 border border-emerald-200/80 p-4 space-y-1">
              <div className="flex items-center gap-2 text-xs font-bold text-[#0B0D12]">
                <Lock className="w-4 h-4 text-emerald-600" />
                {t("$MRDN Stakers (3× S1)", "$MRDN 质押收益 (3× 积分)")}
              </div>
              <p className="text-[11px] text-[#525866]">
                {t("Zero-lock staking earns dual WETH + $MRDN streaming rewards and 3× Season 1 Points.", "无锁仓质押赚取 WETH + $MRDN 双重流式收益与 3 倍第一季积分。")}
              </p>
            </div>
          </div>

          {/* Col 3: Protocol Treasury */}
          <div className="rounded-2xl bg-[#FAFAF8] border border-[#ECEEF2] p-5 flex flex-col justify-between gap-6">
            <div className="w-10 h-10 rounded-xl bg-white border border-[#E2E4EA] flex items-center justify-center">
              <RefreshCw className="w-5 h-5 text-emerald-600" />
            </div>
            <div className="space-y-1.5">
              <h3 className="font-serif text-2xl text-[#0B0D12]">
                {t("20% fuels the protocol", "20% 反哺协议生态")}
              </h3>
              <p className="text-xs text-[#525866] leading-relaxed">
                {t(
                  "The protocol's 20% anchor-side fee share flows transparently on-chain to sustain MERIDIAN's $MRDN staking flywheel, liquidity depth, and Ink ecosystem growth.",
                  "20% 计价资产协议分成全程链上透明流转，用于持续支持 $MRDN 质押飞轮、流动性建设与 Ink 生态扩张。"
                )}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Interactive Calculator: Run the numbers (Volta-style) */}
      <section className="rounded-3xl bg-white border border-[#E6E7EC] p-5 sm:p-7 space-y-5 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h2 className="font-serif text-3xl text-[#0B0D12]">
              {t("Run the numbers", "收益与分成测算")}
            </h2>
            <p className="text-xs text-[#6B7280]">
              {t(
                `Pick a volume amount to see where every ${simVolumeEth.toLocaleString()} ETH of Uniswap V4 volume (1% fee) flows.`,
                `选择交易量规模，实时查看每 ${simVolumeEth.toLocaleString()} ETH 的 Uniswap V4 (1% 费率) 交易手续费去向。`
              )}
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {[10, 50, 100, 500, 1000].map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setSimVolumeEth(v)}
                className={`px-3 py-1.5 rounded-full text-xs font-mono font-semibold border transition ${
                  simVolumeEth === v
                    ? "bg-[#0B0D12] text-white border-[#0B0D12]"
                    : "bg-[#FAFAF8] text-[#525866] border-[#E2E4EA] hover:border-[#0B0D12]/30"
                }`}
              >
                {v.toLocaleString()} ETH
              </button>
            ))}
          </div>
        </div>

        {/* Split Bar */}
        <div className="space-y-3">
          <div className="w-full h-2.5 rounded-full bg-[#ECEEF2] overflow-hidden flex">
            <div
              style={{ width: `${simCreatorSplitPct}%` }}
              className="bg-[#0B0D12] h-full transition-all"
            />
            <div
              style={{ width: `${100 - simCreatorSplitPct}%` }}
              className="bg-emerald-600 h-full transition-all"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
            <div>
              <div className="text-[11px] text-[#6B7280]">{t("Creator / Recipients", "创建者 / 社区分成")}</div>
              <div className="font-mono text-base font-bold text-[#0B0D12]">
                {simCreatorEth.toFixed(3)} ETH
              </div>
              <div className="text-[11px] font-mono text-[#6B7280]">
                {fmtUsdShort(simCreatorEth * ethPriceUsd)} ({simCreatorSplitPct}%)
              </div>
            </div>

            <div>
              <div className="text-[11px] text-[#6B7280]">{t("Protocol Treasury", "协议金库")}</div>
              <div className="font-mono text-base font-bold text-emerald-700">
                {simProtocolEth.toFixed(3)} ETH
              </div>
              <div className="text-[11px] font-mono text-[#6B7280]">
                {fmtUsdShort(simProtocolEth * ethPriceUsd)} ({100 - simCreatorSplitPct}%)
              </div>
            </div>

            <div>
              <div className="text-[11px] text-[#6B7280]">{t("Total 1% V4 Fees", "1% 总手续费")}</div>
              <div className="font-mono text-base font-bold text-[#0B0D12]">
                {simTotalFeeEth.toFixed(3)} ETH
              </div>
              <div className="text-[11px] font-mono text-[#6B7280]">
                {fmtUsdShort(simTotalFeeEth * ethPriceUsd)}
              </div>
            </div>

            <div>
              <div className="text-[11px] text-[#6B7280]">{t("Token-Side Fees", "代币侧手续费")}</div>
              <div className="font-mono text-base font-bold text-orange-600">
                100% Burned
              </div>
              <div className="text-[11px] text-[#6B7280]">
                Sent to 0x0000…dEaD
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#ECEEF2] text-[11px] text-[#6B7280]">
            <span>
              {t(
                `Per ${simVolumeEth.toLocaleString()} ETH traded at 1% Uniswap V4 fee. Default MERIDIAN on-chain split is 80% creator / 20% protocol.`,
                `按 1% Uniswap V4 手续费、每 ${simVolumeEth.toLocaleString()} ETH 交易量计算。MERIDIAN 默认链上分成为 80% 创建者 / 20% 协议。`
              )}
            </span>
            <button
              type="button"
              onClick={() => setSimCreatorSplitPct((p) => (p === 80 ? 70 : 80))}
              className="text-emerald-700 font-semibold hover:underline"
            >
              {simCreatorSplitPct === 80 ? "Compare 70/30 split" : "Reset to 80/20 MERIDIAN split"}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
