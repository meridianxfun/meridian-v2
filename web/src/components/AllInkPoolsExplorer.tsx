import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Search,
  RefreshCw,
  ArrowLeftRight,
  Plus,
  ExternalLink,
  Loader2,
  Droplets,
  Flame,
  TrendingUp,
} from "lucide-react";
import type { Address } from "viem";
import { useLanguage } from "../context/LanguageContext";
import { useLaunchpadData } from "../hooks/useLaunchpadData";
import { getStockMeta } from "../config/stocks";
import { TokenAvatar } from "./Brand";

function resolveLocalLogo(symbol: string): string | undefined {
  const raw = symbol.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  const aliases: Record<string, string> = {
    WETH: "ETH",
    ETH: "ETH",
    USDCE: "USDC",
    USDC: "USDC",
    USDT: "USDT0",
    USDT0: "USDT0",
    USD0: "USDT0",
    KBTC: "KBTC",
    WBTC: "KBTC",
    CBBTC: "KBTC",
    WEETH: "WEETH",
    EZETH: "EZETH",
    RSETH: "RSETH",
    WSTETH: "ETH",
    CBETH: "ETH",
    LINK: "LINK",
    XAUT0: "XAUT0",
    XAUT: "XAUT0",
    RLUSD: "RLUSD",
    USDG: "USDG",
    PYUSD: "PYUSD",
    GHO: "GHO",
    EURC: "EURC",
    SOLVBTC: "SOLVBTC",
    WFRAX: "WFRAX",
    FRAX: "WFRAX",
  };
  if (aliases[raw]) {
    const m = getStockMeta(aliases[raw]);
    if (m.logo) return m.logo;
  }
  // Check exact or xStock stripped (e.g. wNVDAx -> NVDA, NVDAx -> NVDA)
  const direct = getStockMeta(symbol);
  if (direct.logo) return direct.logo;
  const stripped = raw.replace(/^W(?=[A-Z]{2,}X$)/, "").replace(/X$/, "");
  if (stripped && stripped !== raw) {
    const sm = getStockMeta(stripped);
    if (sm.logo) return sm.logo;
  }
  return undefined;
}

function PoolTokenLogo({
  symbol,
  address,
  primarySrc,
  sizeClass = "w-7 h-7",
}: {
  symbol: string;
  address?: string;
  primarySrc?: string;
  sizeClass?: string;
}) {
  const candidates = useMemo(() => {
    const list: string[] = [];
    const local = resolveLocalLogo(symbol);
    if (local) list.push(local);
    if (primarySrc && !primarySrc.includes("missing")) list.push(primarySrc);
    if (address && address.startsWith("0x") && address.length === 42) {
      list.push(`https://dd.dexscreener.com/ds-data/tokens/ink/${address.toLowerCase()}.png`);
    }
    return Array.from(new Set(list));
  }, [symbol, address, primarySrc]);

  const [idx, setIdx] = useState(0);
  useEffect(() => {
    setIdx(0);
  }, [symbol, address, primarySrc]);

  const src = candidates[idx];
  if (!src) {
    return <TokenAvatar symbol={symbol} size="sm" />;
  }
  return (
    <img
      src={src}
      alt={symbol}
      loading="lazy"
      onError={() => setIdx((i) => i + 1)}
      className={`${sizeClass} rounded-full border-2 border-white object-cover bg-white shrink-0`}
    />
  );
}

export interface InkEcosystemPool {
  id: string;
  poolAddress: string;
  name: string;
  baseSymbol: string;
  baseAddress: string;
  baseImage?: string;
  quoteSymbol: string;
  quoteAddress: string;
  quoteImage?: string;
  dexName: string;
  dexId: string;
  feePct: number;
  tvlUsd: number;
  volume24hUsd: number;
  txns24h: number;
  priceChange24h: number;
  estApr: number;
  isMeridian: boolean;
  isXStock: boolean;
  isBlueChip: boolean;
  isV4: boolean;
}

const BLUE_CHIP_SYMBOLS = new Set([
  "ETH",
  "WETH",
  "USDC",
  "USDC.E",
  "USDT",
  "USD₮0",
  "USDT0",
  "KBTC",
  "WBTC",
  "CBETH",
  "WSTETH",
  "EZETH",
  "WEETH",
  "INK",
]);

function parseFeeFromName(name: string, dexId: string): number {
  const m = name.match(/(\d+(?:\.\d+)?)%/);
  if (m) return Number(m[1]);
  if (dexId.includes("meridian")) return 1.0;
  if (dexId.includes("velodrome") || dexId.includes("aerodrome")) return 0.05;
  return 0.3;
}

function fmtUsd(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "$0";
  if (n >= 1_000_000_000) return `$${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(2)}K`;
  return `$${n.toFixed(2)}`;
}

function fmtApr(apr: number): string {
  if (!Number.isFinite(apr) || apr <= 0) return "—";
  if (apr >= 9999) return "9,999%+";
  if (apr >= 100) return `${apr.toFixed(0)}%`;
  return `${apr.toFixed(1)}%`;
}

function fmtCount(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "0";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(Math.round(n));
}

function cleanDexName(raw: string): string {
  const lower = raw.toLowerCase();
  if (lower.includes("uniswap") && lower.includes("v4")) return "Uniswap V4";
  if (lower.includes("uniswap")) return "Uniswap";
  if (lower.includes("velodrome")) return "Velodrome";
  if (lower.includes("calamari")) return "Calamari";
  if (lower.includes("nordstern")) return "Nordstern";
  if (lower.includes("reservoir")) return "Reservoir";
  if (lower.includes("inkyswap")) return "InkySwap";
  if (lower.includes("dyorswap")) return "DyorSwap";
  if (lower.includes("meridian")) return "MERIDIAN";
  return raw.replace(/\s*\(Ink\)\s*/i, "").trim() || "Ink DEX";
}

interface AllInkPoolsExplorerProps {
  onSelectForAddLp: (baseAddr: Address, quoteAddr: Address, baseSym: string, quoteSym: string) => void;
}

export function AllInkPoolsExplorer({ onSelectForAddLp }: AllInkPoolsExplorerProps) {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const { tokens: meridianTokens } = useLaunchpadData();

  const [inkPools, setInkPools] = useState<InkEcosystemPool[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<"all" | "bluechip" | "xstocks" | "meridian" | "v4">("all");
  const [sortBy, setSortBy] = useState<"vol" | "tvl" | "apr" | "txns">("vol");

  const fetchAllInkPools = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const urls = [
        "https://api.geckoterminal.com/api/v2/networks/ink/pools?include=base_token,quote_token,dex&page=1&sort=h24_volume_usd_desc",
        "https://api.geckoterminal.com/api/v2/networks/ink/pools?include=base_token,quote_token,dex&page=2&sort=h24_volume_usd_desc",
        "https://api.geckoterminal.com/api/v2/networks/ink/pools?include=base_token,quote_token,dex&page=1&sort=h24_tx_count_desc",
      ];
      const [responses, bsTokensRes] = await Promise.all([
        Promise.allSettled(
          urls.map((u) => fetch(u, { headers: { Accept: "application/json" } }).then((r) => (r.ok ? r.json() : null)))
        ),
        fetch("https://explorer.inkonchain.com/api/v2/tokens?type=ERC-20")
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
      ]);

      const bsIconByAddr = new Map<string, string>();
      for (const tk of bsTokensRes?.items || []) {
        const h = String(tk?.address || tk?.address_hash || "").toLowerCase();
        const icon = tk?.icon_url;
        if (h && typeof icon === "string" && icon.startsWith("http")) {
          bsIconByAddr.set(h, icon);
        }
      }

      const byAddr = new Map<string, InkEcosystemPool>();

      for (const res of responses) {
        if (res.status !== "fulfilled" || !res.value?.data) continue;
        const payload = res.value;
        const includedMap = new Map<string, any>();
        for (const inc of payload.included || []) {
          includedMap.set(inc.id, inc.attributes || {});
        }

        for (const item of payload.data || []) {
          const attrs = item.attributes || {};
          const poolAddress = String(attrs.address || "").toLowerCase();
          if (!poolAddress || byAddr.has(poolAddress)) continue;

          const baseId = item.relationships?.base_token?.data?.id || "";
          const quoteId = item.relationships?.quote_token?.data?.id || "";
          const dexId = String(item.relationships?.dex?.data?.id || "").toLowerCase();

          const baseInfo = includedMap.get(baseId) || {};
          const quoteInfo = includedMap.get(quoteId) || {};
          const dexInfo = includedMap.get(dexId) || {};

          const rawName = String(attrs.name || "");
          const parts = rawName.split("/").map((x: string) => x.trim());
          const baseSymbol = String(baseInfo.symbol || parts[0] || "TOKEN").trim();
          const quoteSymbol = String(
            quoteInfo.symbol || (parts[1] ? parts[1].replace(/\s+\d+(?:\.\d+)?%.*$/, "") : "ETH")
          ).trim();

          const baseAddress = String(baseInfo.address || baseId.replace(/^ink_/, "") || "");
          const quoteAddress = String(quoteInfo.address || quoteId.replace(/^ink_/, "") || "");
          if (!baseAddress || !quoteAddress) continue;

          const tvlUsd = Number(attrs.reserve_in_usd || 0);
          const volume24hUsd = Number(attrs.volume_usd?.h24 || 0);
          const txns24h =
            Number(attrs.transactions?.h24?.buys || 0) + Number(attrs.transactions?.h24?.sells || 0);
          const priceChange24h = Number(attrs.price_change_percentage?.h24 || 0);
          const feePct = parseFeeFromName(rawName, dexId);
          const estApr = tvlUsd > 50 ? ((volume24hUsd * (feePct / 100) * 365) / tvlUsd) * 100 : 0;

          const dexName = cleanDexName(String(dexInfo.name || dexId));
          const bUp = baseSymbol.toUpperCase();
          const qUp = quoteSymbol.toUpperCase();
          const isXStock =
            (bUp.startsWith("W") && bUp.endsWith("X")) ||
            (qUp.startsWith("W") && qUp.endsWith("X")) ||
            bUp.endsWith("X") && ["NVDAX", "TSLAX", "AAPLX", "SPYX", "QQQX", "MSTRX", "MSFTX", "GOOGLX", "PLTRX", "METAX", "AMZNX", "COINX"].some((s) => bUp.includes(s) || qUp.includes(s));
          const isBlueChip = BLUE_CHIP_SYMBOLS.has(bUp) && BLUE_CHIP_SYMBOLS.has(qUp);
          const isV4 = dexId.includes("v4") || dexName.toLowerCase().includes("v4");

          byAddr.set(poolAddress, {
            id: item.id || poolAddress,
            poolAddress,
            name: `${baseSymbol} / ${quoteSymbol}`,
            baseSymbol,
            baseAddress,
            baseImage:
              (baseInfo.image_url && !String(baseInfo.image_url).includes("missing")
                ? baseInfo.image_url
                : undefined) || bsIconByAddr.get(baseAddress.toLowerCase()),
            quoteSymbol,
            quoteAddress,
            quoteImage:
              (quoteInfo.image_url && !String(quoteInfo.image_url).includes("missing")
                ? quoteInfo.image_url
                : undefined) || bsIconByAddr.get(quoteAddress.toLowerCase()),
            dexName,
            dexId,
            feePct,
            tvlUsd,
            volume24hUsd,
            txns24h,
            priceChange24h,
            estApr,
            isMeridian: dexId.includes("meridian"),
            isXStock,
            isBlueChip,
            isV4,
          });
        }
      }

      setInkPools(Array.from(byAddr.values()));
    } catch (e: any) {
      setError(e?.message || "Failed to load Ink ecosystem pools");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAllInkPools();
  }, [fetchAllInkPools]);

  // Merge GeckoTerminal ALL-Ink pools with live MERIDIAN launchpad pools
  const mergedPools = useMemo(() => {
    const map = new Map<string, InkEcosystemPool>();
    for (const p of inkPools) {
      map.set(p.poolAddress.toLowerCase(), p);
    }

    for (const tk of meridianTokens) {
      const addr = tk.pool.toLowerCase();
      const existing = map.get(addr);
      const quoteSym = tk.anchorSymbol === "WETH" ? "ETH" : tk.anchorSymbol;
      if (existing) {
        map.set(addr, {
          ...existing,
          isMeridian: true,
          dexName: "MERIDIAN · V4",
          baseImage: existing.baseImage || tk.imageURI || undefined,
        });
      } else {
        const tvlUsd = Math.max(tk.fdvUsd * 0.25 || 0, 0);
        const volume24hUsd = tk.volume24hUsd || 0;
        const estApr = tvlUsd > 50 ? ((volume24hUsd * 0.01 * 365) / tvlUsd) * 100 : 0;
        const isXStock = quoteSym.toLowerCase().endsWith("x") && quoteSym.toLowerCase().startsWith("w");
        map.set(addr, {
          id: `meridian_${addr}`,
          poolAddress: addr,
          name: `${tk.symbol} / ${quoteSym}`,
          baseSymbol: tk.symbol,
          baseAddress: tk.address,
          baseImage: tk.imageURI || undefined,
          quoteSymbol: quoteSym,
          quoteAddress: tk.anchorToken,
          dexName: "MERIDIAN · V4",
          dexId: "meridian-v4",
          feePct: 1.0,
          tvlUsd,
          volume24hUsd,
          txns24h: 0,
          priceChange24h: 0,
          estApr,
          isMeridian: true,
          isXStock,
          isBlueChip: false,
          isV4: true,
        });
      }
    }

    return Array.from(map.values());
  }, [inkPools, meridianTokens]);

  const filteredPools = useMemo(() => {
    const q = search.trim().toLowerCase();
    return mergedPools
      .filter((p) => {
        if (category === "bluechip" && !p.isBlueChip) return false;
        if (category === "xstocks" && !p.isXStock) return false;
        if (category === "meridian" && !p.isMeridian) return false;
        if (category === "v4" && !p.isV4) return false;
        if (q) {
          return (
            p.baseSymbol.toLowerCase().includes(q) ||
            p.quoteSymbol.toLowerCase().includes(q) ||
            p.name.toLowerCase().includes(q) ||
            p.dexName.toLowerCase().includes(q) ||
            p.baseAddress.toLowerCase().includes(q) ||
            p.quoteAddress.toLowerCase().includes(q) ||
            p.poolAddress.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === "tvl") return b.tvlUsd - a.tvlUsd;
        if (sortBy === "apr") return b.estApr - a.estApr;
        if (sortBy === "txns") return b.txns24h - a.txns24h;
        return b.volume24hUsd - a.volume24hUsd;
      });
  }, [mergedPools, search, category, sortBy]);

  const summary = useMemo(() => {
    const totalTvl = mergedPools.reduce((s, p) => s + (p.tvlUsd || 0), 0);
    const totalVol = mergedPools.reduce((s, p) => s + (p.volume24hUsd || 0), 0);
    const totalTxns = mergedPools.reduce((s, p) => s + (p.txns24h || 0), 0);
    return { totalTvl, totalVol, totalTxns, count: mergedPools.length };
  }, [mergedPools]);

  return (
    <section className="space-y-4">
      {/* Calamari-style Ecosystem KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4 shadow-2xs">
          <div className="text-[11px] font-mono uppercase tracking-wider text-[#6B7280]">
            {t("Ink Pools TVL", "Ink 生态池 TVL")}
          </div>
          <div className="mt-1 text-xl font-bold font-mono text-[#0B0D12] tabular-nums">
            {fmtUsd(summary.totalTvl)}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4 shadow-2xs">
          <div className="text-[11px] font-mono uppercase tracking-wider text-[#6B7280]">
            {t("24h Ink Volume", "24h Ink 成交量")}
          </div>
          <div className="mt-1 text-xl font-bold font-mono text-emerald-700 tabular-nums">
            {fmtUsd(summary.totalVol)}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4 shadow-2xs">
          <div className="text-[11px] font-mono uppercase tracking-wider text-[#6B7280]">
            {t("24h Swaps", "24h 交易笔数")}
          </div>
          <div className="mt-1 text-xl font-bold font-mono text-[#0B0D12] tabular-nums">
            {fmtCount(summary.totalTxns)}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4 shadow-2xs">
          <div className="text-[11px] font-mono uppercase tracking-wider text-[#6B7280]">
            {t("Indexed Ink Pools", "已收录 Ink 池子")}
          </div>
          <div className="mt-1 text-xl font-bold font-mono text-[#0B0D12] tabular-nums">
            {summary.count}
          </div>
        </div>
      </div>

      {/* Main Calamari-style Pools Explorer Card */}
      <div className="bg-white rounded-2xl border border-[#E5E7EB] shadow-2xs overflow-hidden">
        {/* Toolbar: Search + Category Filter Pills + Sort + Refresh */}
        <div className="p-4 sm:p-5 border-b border-[#E5E7EB] space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t(
                  "Search any Ink token, pair, DEX, or contract address…",
                  "搜索任意 Ink 代币、交易对、DEX 或合约地址…"
                )}
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#F8F9FA] border border-[#E2E4EA] text-xs text-[#0B0D12] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#0B0D12] focus:bg-white transition"
              />
            </div>

            <div className="flex items-center gap-2">
              <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#F8F9FA] border border-[#E2E4EA]">
                {(
                  [
                    { id: "vol", label: t("Volume", "成交量") },
                    { id: "tvl", label: "TVL" },
                    { id: "apr", label: t("Est. APR", "估算 APR") },
                    { id: "txns", label: t("Txns", "笔数") },
                  ] as const
                ).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSortBy(s.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition ${
                      sortBy === s.id
                        ? "bg-[#0B0D12] text-white"
                        : "text-[#525866] hover:text-[#0B0D12]"
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={fetchAllInkPools}
                title={t("Refresh live Ink pools", "刷新实时 Ink 资金池")}
                className="p-2 rounded-xl bg-[#F8F9FA] border border-[#E2E4EA] text-[#525866] hover:text-[#0B0D12] hover:bg-white transition"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              </button>
            </div>
          </div>

          {/* Category Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {(
              [
                { id: "all", label: t("All Ink Pools", "全部 Ink 池"), icon: Droplets },
                { id: "bluechip", label: t("Blue Chips & Stables", "主流币 / 稳定币"), icon: TrendingUp },
                { id: "xstocks", label: t("xStocks Equities", "xStocks 美股"), icon: Flame },
                { id: "meridian", label: "MERIDIAN", icon: Flame },
                { id: "v4", label: "Uniswap V4", icon: Droplets },
              ] as const
            ).map((cat) => {
              const Icon = cat.icon;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategory(cat.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition border ${
                    category === cat.id
                      ? "bg-emerald-50 border-emerald-300 text-emerald-800"
                      : "bg-white border-[#E5E7EB] text-[#525866] hover:text-[#0B0D12] hover:border-[#D1D5DB]"
                  }`}
                >
                  <Icon className="w-3 h-3" />
                  {cat.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Loading / Error / Empty */}
        {loading && mergedPools.length === 0 ? (
          <div className="py-16 flex flex-col items-center justify-center gap-2 text-[#6B7280]">
            <Loader2 className="w-5 h-5 animate-spin text-emerald-600" />
            <span className="text-xs font-mono">
              {t("Indexing live Ink Mainnet pools across all DEXs…", "正在加载 Ink 主网全生态实时资金池…")}
            </span>
          </div>
        ) : error && mergedPools.length === 0 ? (
          <div className="py-12 text-center text-xs text-rose-600">{error}</div>
        ) : filteredPools.length === 0 ? (
          <div className="py-12 text-center text-xs text-[#6B7280]">
            {t("No pools match your filter. Try clearing search or switching category.", "未找到匹配的资金池，请更换筛选条件。")}
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-[11px] font-mono uppercase tracking-wider text-[#6B7280]">
                    <th className="py-3 pl-5 pr-3">{t("Pool / DEX", "资金池 / DEX")}</th>
                    <th className="py-3 px-3 text-right">TVL</th>
                    <th className="py-3 px-3 text-right">{t("Volume 24h", "24h 成交量")}</th>
                    <th className="py-3 px-3 text-right">{t("Txns 24h", "24h 笔数")}</th>
                    <th className="py-3 px-3 text-right">{t("Est. APR*", "估算 APR*")}</th>
                    <th className="py-3 pl-3 pr-5 text-right">{t("Actions", "操作")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F1F4] text-sm">
                  {filteredPools.map((pool) => (
                    <tr
                      key={pool.id}
                      className="hover:bg-[#F9FAFB]/80 transition group"
                    >
                      <td className="py-3.5 pl-5 pr-3">
                        <div className="flex items-center gap-3">
                          <div className="flex items-center -space-x-2 shrink-0">
                            <PoolTokenLogo
                              symbol={pool.baseSymbol}
                              address={pool.baseAddress}
                              primarySrc={pool.baseImage}
                              sizeClass="w-7 h-7"
                            />
                            <PoolTokenLogo
                              symbol={pool.quoteSymbol}
                              address={pool.quoteAddress}
                              primarySrc={pool.quoteImage}
                              sizeClass="w-6 h-6"
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 font-semibold text-[#0B0D12]">
                              <span className="truncate">{pool.baseSymbol} / {pool.quoteSymbol}</span>
                              <span className="px-1.5 py-0.5 rounded bg-[#F3F4F6] text-[10px] font-mono text-[#525866]">
                                {pool.feePct}%
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 mt-0.5">
                              <span
                                className={`text-[10px] font-mono px-1.5 py-0.2 rounded ${
                                  pool.isMeridian
                                    ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                    : pool.isV4
                                    ? "bg-indigo-50 text-indigo-700 border border-indigo-200"
                                    : "bg-[#F3F4F6] text-[#6B7280]"
                                }`}
                              >
                                {pool.dexName}
                              </span>
                              {pool.isXStock && (
                                <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-amber-50 text-amber-700 border border-amber-200">
                                  xStock
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-3 text-right font-mono font-semibold text-[#0B0D12] tabular-nums">
                        {fmtUsd(pool.tvlUsd)}
                      </td>

                      <td className="py-3.5 px-3 text-right font-mono font-semibold text-[#0B0D12] tabular-nums">
                        {fmtUsd(pool.volume24hUsd)}
                      </td>

                      <td className="py-3.5 px-3 text-right font-mono text-xs text-[#525866] tabular-nums">
                        {fmtCount(pool.txns24h)}
                      </td>

                      <td className="py-3.5 px-3 text-right font-mono font-bold text-emerald-700 tabular-nums">
                        {fmtApr(pool.estApr)}
                      </td>

                      <td className="py-3.5 pl-3 pr-5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              navigate(`/swap?from=${pool.quoteAddress}&to=${pool.baseAddress}`)
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0B0D12] text-white text-xs font-semibold hover:bg-[#1F2430] transition"
                          >
                            <ArrowLeftRight className="w-3 h-3" />
                            Swap
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onSelectForAddLp(
                                pool.baseAddress as Address,
                                pool.quoteAddress as Address,
                                pool.baseSymbol,
                                pool.quoteSymbol
                              )
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold hover:bg-emerald-100 transition"
                          >
                            <Plus className="w-3 h-3" />
                            LP
                          </button>
                          <a
                            href={`https://explorer.inkonchain.com/address/${pool.poolAddress}`}
                            target="_blank"
                            rel="noreferrer"
                            title="Ink Explorer"
                            className="p-1.5 rounded-lg border border-[#E5E7EB] text-[#6B7280] hover:text-[#0B0D12] hover:bg-[#F3F4F6] transition"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Card List (Zero Overlap, Super Clean) */}
            <div className="md:hidden divide-y divide-[#F0F1F4]">
              {filteredPools.map((pool) => (
                <div key={pool.id} className="p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="flex items-center -space-x-2 shrink-0">
                        <PoolTokenLogo
                          symbol={pool.baseSymbol}
                          address={pool.baseAddress}
                          primarySrc={pool.baseImage}
                          sizeClass="w-7 h-7"
                        />
                        <PoolTokenLogo
                          symbol={pool.quoteSymbol}
                          address={pool.quoteAddress}
                          primarySrc={pool.quoteImage}
                          sizeClass="w-6 h-6"
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="font-semibold text-sm text-[#0B0D12] truncate">
                          {pool.baseSymbol} / {pool.quoteSymbol}
                        </div>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-[#F3F4F6] text-[#525866]">
                            {pool.dexName} · {pool.feePct}%
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="text-[10px] font-mono uppercase text-[#6B7280]">Est. APR*</div>
                      <div className="font-mono font-bold text-sm text-emerald-700">
                        {fmtApr(pool.estApr)}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 rounded-xl bg-[#F8F9FA] p-2.5 text-center">
                    <div>
                      <div className="text-[10px] font-mono text-[#6B7280]">TVL</div>
                      <div className="text-xs font-mono font-semibold text-[#0B0D12]">{fmtUsd(pool.tvlUsd)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] font-mono text-[#6B7280]">Vol 24h</div>
                      <div className="text-xs font-mono font-semibold text-[#0B0D12]">{fmtUsd(pool.volume24hUsd)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] font-mono text-[#6B7280]">Txns 24h</div>
                      <div className="text-xs font-mono font-semibold text-[#0B0D12]">{fmtCount(pool.txns24h)}</div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        navigate(`/swap?from=${pool.quoteAddress}&to=${pool.baseAddress}`)
                      }
                      className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-[#0B0D12] text-white text-xs font-semibold"
                    >
                      <ArrowLeftRight className="w-3.5 h-3.5" />
                      Swap
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onSelectForAddLp(
                          pool.baseAddress as Address,
                          pool.quoteAddress as Address,
                          pool.baseSymbol,
                          pool.quoteSymbol
                        )
                      }
                      className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add LP
                    </button>
                    <a
                      href={`https://explorer.inkonchain.com/address/${pool.poolAddress}`}
                      target="_blank"
                      rel="noreferrer"
                      className="p-2 rounded-xl border border-[#E5E7EB] text-[#525866]"
                    >
                      <ExternalLink className="w-4 h-4" />
                    </a>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {/* Footnote */}
        <div className="px-5 py-3 bg-[#F9FAFB] border-t border-[#E5E7EB] text-[11px] font-mono text-[#6B7280]">
          * {t(
            "Estimated APR is derived from live 24h volume × pool fee ÷ TVL across Ink Mainnet DEXs (variable, not guaranteed).",
            "估算 APR 基于 Ink 主网各 DEX 实时 24h 成交量 × 费率 ÷ TVL 计算（浮动数据，非保证收益）。"
          )}
        </div>
      </div>
    </section>
  );
}
