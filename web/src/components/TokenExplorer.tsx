import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import {
  Search,
  LayoutGrid,
  List,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Check,
  RefreshCw,
  Plus,
  X,
  ExternalLink,
  Star,
} from "lucide-react";
import { STOCK_META, getPairTicker } from "../config/stocks";
import { StockBadge, TokenAvatar, OfficialTokenBadge, isOfficialToken, formatUsd } from "./Brand";
import { useLanguage } from "../context/LanguageContext";
import type { TokenItem, AnchorMarketItem } from "../hooks/useLaunchpadData";

export type SortMode = "mcap" | "new" | "volume";
type MarketTab = "top" | "new" | "volume" | "graduated" | "burned" | "watchlist" | "holders" | "antisnipe";
type CategoryFilter = "all" | "stock" | "crypto";
type ViewMode = "grid" | "list";

interface TokenExplorerProps {
  tokens: TokenItem[];
  anchors?: AnchorMarketItem[];
  loading: boolean;
  onRefresh: () => void;
  title?: string;
  explorerUrl?: string;
  syncUrl?: boolean;
  showTrending?: boolean;
}

const FEATURED_PAIR_TILES = ["ETH", "USDC", "QUOTRON", "NVDA", "AAPL", "TSLA"];

function parseSortFromUrl(searchParams: URLSearchParams, hash: string): SortMode | null {
  const hashMatch = hash.match(/sort=(mcap|fdv|new|recent|vol|volume)/i);
  const raw = (hashMatch?.[1] || searchParams.get("sort") || "").toLowerCase();
  if (raw === "vol" || raw === "volume") return "volume";
  if (raw === "new" || raw === "recent") return "new";
  if (raw === "mcap" || raw === "fdv") return "mcap";
  return null;
}

export function TokenExplorer({
  tokens,
  anchors,
  loading,
  onRefresh,
  title = "Markets",
  explorerUrl = "https://explorer.inkonchain.com",
  syncUrl = true,
  showTrending = true,
}: TokenExplorerProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { t } = useLanguage();

  const initialSort = parseSortFromUrl(searchParams, location.hash) || "mcap";
  const [query, setQuery] = useState(syncUrl ? searchParams.get("q") || "" : "");
  const [sort, setSort] = useState<SortMode>(initialSort);
  const [tab, setTab] = useState<MarketTab>(
    initialSort === "volume" ? "volume" : initialSort === "new" ? "new" : "top"
  );
  const [category, setCategory] = useState<CategoryFilter>("all");
  const [pairFilter, setPairFilter] = useState<string>(
    syncUrl ? searchParams.get("stock")?.toUpperCase() || "ALL" : "ALL"
  );
  const [viewMode, setViewMode] = useState<ViewMode>("grid");
  const [morePairsOpen, setMorePairsOpen] = useState(false);
  const [pairSearch, setPairSearch] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [watchlist, setWatchlist] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem("meridian_watchlist_v1");
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.map((x) => String(x).toLowerCase()) : [];
    } catch {
      return [];
    }
  });

  const toggleWatch = (e: React.MouseEvent, addr: string) => {
    e.stopPropagation();
    const low = addr.toLowerCase();
    setWatchlist((prev) => {
      const next = prev.includes(low) ? prev.filter((x) => x !== low) : [...prev, low];
      try {
        localStorage.setItem("meridian_watchlist_v1", JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const dropdownRef = useRef<HTMLDivElement>(null);
  const trendingRef = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const parsed = parseSortFromUrl(searchParams, location.hash);
    if (parsed && parsed !== sort) {
      setSort(parsed);
      setTab(parsed === "volume" ? "volume" : parsed === "new" ? "new" : "top");
    }
    if (syncUrl) {
      const stockParam = searchParams.get("stock")?.toUpperCase();
      if (stockParam && stockParam !== pairFilter) {
        setPairFilter(stockParam);
      }
      const qParam = searchParams.get("q");
      if (qParam !== null && qParam !== query) {
        setQuery(qParam);
      }
    }
  }, [searchParams, location.hash]);

  useEffect(() => {
    if (!morePairsOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setMorePairsOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [morePairsOpen]);

  const handleSortChange = (next: SortMode) => {
    setSort(next);
    if (next === "mcap") setTab("top");
    else if (next === "new") setTab("new");
    else setTab("volume");

    if (!syncUrl) return;
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set("sort", next);
    setSearchParams(nextParams, { replace: true });
  };

  const handleTabChange = (nextTab: MarketTab) => {
    setTab(nextTab);
    if (nextTab === "top") handleSortChange("mcap");
    else if (nextTab === "new") handleSortChange("new");
    else if (nextTab === "volume") handleSortChange("volume");
  };

  const handlePairChange = (sym: string) => {
    setPairFilter(sym);
    setMorePairsOpen(false);
    setPairSearch("");
    if (!syncUrl) return;
    const nextParams = new URLSearchParams(searchParams);
    if (sym === "ALL") {
      nextParams.delete("stock");
    } else {
      nextParams.set("stock", sym);
    }
    setSearchParams(nextParams, { replace: true });
  };

  const allPairs = useMemo(() => {
    if (anchors && anchors.length > 0) {
      return anchors.map((a) => ({
        symbol: a.symbol,
        ticker: getPairTicker(a.symbol),
        name: a.name,
        category: a.category || STOCK_META[a.symbol]?.category || "stock",
      }));
    }
    return Object.keys(STOCK_META)
      .filter((s) => s !== "AI")
      .map((s) => ({
        symbol: s,
        ticker: getPairTicker(s),
        name: STOCK_META[s].name,
        category: STOCK_META[s].category || "stock",
      }));
  }, [anchors]);

  const pairCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const t of tokens) {
      map[t.anchorSymbol] = (map[t.anchorSymbol] || 0) + 1;
    }
    return map;
  }, [tokens]);

  const dropdownPairs = useMemo(() => {
    const q = pairSearch.trim().toLowerCase();
    return allPairs.filter((p) => {
      if (category !== "all" && p.category !== category) return false;
      if (!q) return true;
      return (
        p.symbol.toLowerCase().includes(q) ||
        p.ticker.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q)
      );
    });
  }, [allPairs, category, pairSearch]);

  const trendingTokens = useMemo(() => {
    return [...tokens]
      .sort((a, b) => {
        const scoreA = a.volume24hUsd * 2 + a.fdvUsd * 0.1 + a.tradeCount * 50;
        const scoreB = b.volume24hUsd * 2 + b.fdvUsd * 0.1 + b.tradeCount * 50;
        return scoreB - scoreA;
      })
      .slice(0, 10);
  }, [tokens]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = tokens.filter((t) => {
      const pairCat = STOCK_META[t.anchorSymbol]?.category || "stock";
      if (category !== "all" && pairCat !== category) return false;
      if (pairFilter !== "ALL" && t.anchorSymbol !== pairFilter) return false;
      if (tab === "watchlist" && !watchlist.includes(t.address.toLowerCase())) return false;
      if (tab === "graduated") {
        const lower = t.address.toLowerCase();
        const isBonded =
          lower === "0xe7d95af2a587407fcefc732c8755c3a693bf37e6" || t.fdvUsd >= 69000;
        if (!isBonded) return false;
      }
      if (tab === "burned" && (t.totalTokensBurned || 0) <= 0) return false;
      if (tab === "holders" && t.feeMode !== 0) return false;
      if (tab === "antisnipe" && !t.antiSnipe) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.symbol.toLowerCase().includes(q) ||
        t.anchorSymbol.toLowerCase().includes(q) ||
        getPairTicker(t.anchorSymbol).toLowerCase().includes(q) ||
        t.address.toLowerCase().includes(q)
      );
    });

    list = [...list].sort((a, b) => {
      if (tab === "burned") return (b.totalTokensBurned || 0) - (a.totalTokensBurned || 0);
      if (sort === "mcap") return b.fdvUsd - a.fdvUsd;
      if (sort === "new") return b.createdAt - a.createdAt;
      if (b.volume24hUsd !== a.volume24hUsd) return b.volume24hUsd - a.volume24hUsd;
      return b.fdvUsd - a.fdvUsd;
    });

    return list;
  }, [tokens, query, sort, tab, category, pairFilter, watchlist]);

  const copyAddr = (e: React.MouseEvent, addr: string) => {
    e.stopPropagation();
    navigator.clipboard.writeText(addr);
    setCopiedId(addr);
    setTimeout(() => setCopiedId(null), 1400);
  };

  const scrollTrending = (dir: -1 | 1) => {
    if (!trendingRef.current) return;
    trendingRef.current.scrollBy({ left: dir * 320, behavior: "smooth" });
  };

  const hasCustomImage = (uri?: string) =>
    Boolean(uri && (uri.startsWith("http") || uri.startsWith("data:image/")));

  const formatAge = (ts: number) => {
    if (!ts) return "—";
    const diff = Math.max(0, Math.floor(Date.now() / 1000) - ts);
    if (diff < 60) return `${diff}s`;
    if (diff < 3600) return `${Math.floor(diff / 60)}m`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h`;
    return `${Math.floor(diff / 86400)}d`;
  };

  const formatPrice = (p: number) => {
    if (!p || p <= 0) return "$0.00";
    if (p < 0.0001) return `$${p.toExponential(2)}`;
    if (p < 1) return `$${p.toFixed(5)}`;
    return formatUsd(p);
  };

  const isSelectedOutsideFeatured =
    pairFilter !== "ALL" && !FEATURED_PAIR_TILES.includes(pairFilter);

  return (
    <div className="space-y-12">
      {/* Montra-Style Trending Carousel */}
      {showTrending && trendingTokens.length > 0 && (
        <section aria-labelledby="trending-title" className="space-y-4">
          <div className="flex items-end justify-between gap-4">
            <div>
              <h2 id="trending-title" className="font-serif text-2xl sm:text-3xl text-[#0B0D12] tracking-tight">
                {t("Trending", "热门趋势")}
              </h2>
            </div>
            <div className="hidden sm:flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => scrollTrending(-1)}
                aria-label="Scroll trending left"
                className="w-9 h-9 rounded-full bg-white border border-[#E2E4EA] hover:border-[#0B0D12]/40 text-[#525866] hover:text-[#0B0D12] inline-flex items-center justify-center transition"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => scrollTrending(1)}
                aria-label="Scroll trending right"
                className="w-9 h-9 rounded-full bg-white border border-[#E2E4EA] hover:border-[#0B0D12]/40 text-[#525866] hover:text-[#0B0D12] inline-flex items-center justify-center transition"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <ol
            ref={trendingRef}
            className="-mx-4 px-4 sm:mx-0 sm:px-0 grid grid-flow-col auto-cols-[62%] sm:auto-cols-[31%] lg:auto-cols-[23.5%] xl:auto-cols-[19%] gap-4 overflow-x-auto snap-x snap-mandatory pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {trendingTokens.map((t, idx) => (
              <li key={t.address} className="snap-start min-w-0">
                <div
                  onClick={() => navigate(`/tokens/${t.address}`)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === "Enter" && navigate(`/tokens/${t.address}`)}
                  className="group cursor-pointer space-y-3"
                >
                  <div className="relative aspect-square w-full rounded-2xl overflow-hidden bg-white border border-[#E6E7EC] group-hover:border-[#0B0D12]/30 transition flex items-center justify-center shadow-2xs">
                    {hasCustomImage(t.imageURI) ? (
                      <img
                        src={t.imageURI}
                        alt={t.symbol}
                        className="w-full h-full object-cover group-hover:scale-[1.04] transition-transform duration-300"
                      />
                    ) : (
                      <TokenAvatar symbol={t.symbol} imageURI={t.imageURI} size="lg" />
                    )}
                    <span className="absolute bottom-2 right-2 p-0.5 rounded-full bg-white/95 shadow-sm ring-1 ring-black/5">
                      <StockBadge symbol={t.anchorSymbol} size="xs" />
                    </span>
                    {isOfficialToken(t.address) && (
                      <OfficialTokenBadge className="absolute top-2 left-2" />
                    )}
                  </div>

                  <div className="space-y-0.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-serif italic text-xl leading-none text-[#8A909E] shrink-0">
                        {idx + 1}
                      </span>
                      <span className="text-sm font-bold text-[#0B0D12] truncate">${t.symbol}</span>
                      {isOfficialToken(t.address) && <OfficialTokenBadge compact />}
                      <span className="text-[11px] font-mono text-[#6B7280] shrink-0">
                        /{getPairTicker(t.anchorSymbol)}
                      </span>
                    </div>
                    <div className="flex items-baseline justify-between gap-2 pl-5">
                      <span className="text-sm font-bold font-mono text-[#0B0D12]">
                        {formatUsd(t.fdvUsd)}
                      </span>
                      <span className="text-[11px] font-mono text-emerald-700 font-medium">
                        {t.volume24hUsd > 0 ? `Vol ${formatUsd(t.volume24hUsd)}` : formatAge(t.createdAt)}
                      </span>
                    </div>
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}

      {/* Montra-Style Markets Section + StonkFun Sort/Pair Controls */}
      <section id="markets-title" aria-labelledby="markets-heading" className="scroll-mt-24 space-y-5">
        {/* Row 1: Title + Search + Grid/List Segmented Toggle */}
        <div className="grid grid-cols-[1fr_auto] sm:grid-cols-[1fr_minmax(220px,320px)_auto] items-center gap-3">
          <div className="flex items-baseline gap-3 min-w-0">
            <h2
              id="markets-heading"
              className="font-serif text-2xl sm:text-3xl text-[#0B0D12] tracking-tight"
            >
              {title}
            </h2>
            <span className="text-xs font-mono text-[#6B7280]">
              {filtered.length.toLocaleString()} {filtered.length === 1 ? t("token", "个代币") : t("tokens", "个代币")}
            </span>
          </div>

          <div className="col-span-2 sm:col-span-1 sm:col-start-2 sm:row-start-1 relative">
            <Search className="w-4 h-4 text-[#8A909E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("Search markets, ticker or address", "搜索代币、代码或合约地址")}
              className="w-full h-10 pl-10 pr-9 rounded-xl bg-white border border-[#E2E4EA] text-sm text-[#0B0D12] placeholder:text-[#8A909E] focus:outline-none focus:border-[#0B0D12] transition"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-[#8A909E] hover:text-[#0B0D12]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="col-start-2 row-start-1 sm:col-start-3 flex items-center gap-1.5">
            <div className="inline-flex items-center p-0.5 rounded-xl bg-white border border-[#E2E4EA]">
              <button
                type="button"
                onClick={() => setViewMode("grid")}
                aria-label="Grid view"
                className={`w-8 h-8 rounded-lg inline-flex items-center justify-center transition ${
                  viewMode === "grid"
                    ? "bg-[#0B0D12] text-white"
                    : "text-[#6B7280] hover:text-[#0B0D12]"
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode("list")}
                aria-label="List view"
                className={`w-8 h-8 rounded-lg inline-flex items-center justify-center transition ${
                  viewMode === "list"
                    ? "bg-[#0B0D12] text-white"
                    : "text-[#6B7280] hover:text-[#0B0D12]"
                }`}
              >
                <List className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={onRefresh}
              title="Refresh live on-chain markets"
              className="w-9 h-9 rounded-xl bg-white border border-[#E2E4EA] text-[#525866] hover:text-[#0B0D12] hover:border-[#0B0D12]/30 inline-flex items-center justify-center transition"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>

        {/* Row 2: Montra Underline Tabs + StonkFun Sort (Mcap / New / Vol) */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E6E7EC]">
          <div className="flex items-center gap-5 sm:gap-7 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {(
              [
                ["top", t("Top", "热门")],
                ["new", t("New", "最新")],
                ["volume", t("Vol", "成交量")],
                ["graduated", t("Graduated", "已毕业")],
                ["burned", t("Highest Burn", "销毁最高")],
                ["watchlist", watchlist.length > 0 ? `★ ${t("Watchlist", "自选")} (${watchlist.length})` : `★ ${t("Watchlist", "自选")}`],
                ["holders", t("Pays holders", "持币分红")],
                ["antisnipe", t("Anti-snipe", "防狙击")],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => handleTabChange(k)}
                className={`pb-3 text-sm font-medium whitespace-nowrap transition border-b-2 -mb-px ${
                  tab === k
                    ? "text-[#0B0D12] border-[#0B0D12] font-semibold"
                    : "text-[#6B7280] border-transparent hover:text-[#0B0D12]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 pb-2.5 sm:pb-2 shrink-0">
            <span className="text-[11px] font-medium text-[#8A909E]">{t("Sort", "排序")}</span>
            <div className="inline-flex items-center p-0.5 rounded-full bg-white border border-[#E2E4EA]">
              {(
                [
                  ["mcap", t("Mcap", "市值")],
                  ["new", t("New", "最新")],
                  ["volume", t("Vol", "成交量")],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => handleSortChange(k)}
                  className={`px-3 py-1 rounded-full text-[11px] font-semibold transition ${
                    sort === k
                      ? "bg-[#0B0D12] text-white"
                      : "text-[#525866] hover:text-[#0B0D12]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Row 3: Montra Pair Tiles + More Pairs Dropdown */}
        <div className="relative" ref={dropdownRef}>
          <div className="flex items-stretch gap-2">
            <div className="flex-1 flex items-stretch gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {/* All Tile */}
              <button
                type="button"
                onClick={() => {
                  setCategory("all");
                  handlePairChange("ALL");
                }}
                className={`h-12 min-w-[116px] sm:flex-1 px-3 rounded-xl border text-left flex flex-col justify-center shrink-0 transition ${
                  pairFilter === "ALL" && category === "all"
                    ? "bg-[#0B0D12] text-white border-[#0B0D12]"
                    : "bg-white text-[#0B0D12] border-[#E2E4EA] hover:border-[#0B0D12]/40"
                }`}
              >
                <span className="text-xs font-semibold leading-tight">All</span>
                <span
                  className={`text-[11px] leading-tight mt-0.5 ${
                    pairFilter === "ALL" && category === "all" ? "text-white/70" : "text-[#6B7280]"
                  }`}
                >
                  Every pair
                </span>
              </button>

              {/* Featured Pair Tiles */}
              {FEATURED_PAIR_TILES.map((sym) => {
                const active = pairFilter === sym;
                const count = pairCounts[sym] || 0;
                return (
                  <button
                    key={sym}
                    type="button"
                    onClick={() => handlePairChange(sym)}
                    className={`h-12 min-w-[120px] sm:flex-1 pl-2.5 pr-2.5 rounded-xl border text-left flex items-center gap-2 shrink-0 transition ${
                      active
                        ? "bg-emerald-50 border-emerald-400 text-[#0B0D12]"
                        : "bg-white border-[#E2E4EA] hover:border-[#0B0D12]/40 text-[#0B0D12]"
                    }`}
                  >
                    <StockBadge symbol={sym} size="sm" />
                    <span className="min-w-0 flex flex-col">
                      <span className="text-xs font-semibold leading-tight truncate">
                        {getPairTicker(sym)}
                      </span>
                      <span className="text-[11px] text-[#6B7280] leading-tight truncate">
                        {count > 0 ? `${count} live` : STOCK_META[sym]?.category === "crypto" ? "Crypto" : "xStock"}
                      </span>
                    </span>
                  </button>
                );
              })}

              {/* If user picked another pair from More Pairs, show it as an active tile */}
              {isSelectedOutsideFeatured && (
                <button
                  type="button"
                  onClick={() => handlePairChange("ALL")}
                  className="h-12 min-w-[128px] pl-2.5 pr-2.5 rounded-xl border bg-emerald-50 border-emerald-400 text-[#0B0D12] text-left flex items-center gap-2 shrink-0"
                >
                  <StockBadge symbol={pairFilter} size="sm" />
                  <span className="min-w-0 flex flex-col flex-1">
                    <span className="text-xs font-semibold leading-tight truncate">
                      {getPairTicker(pairFilter)}
                    </span>
                    <span className="text-[10px] text-emerald-700 leading-tight">Click to clear</span>
                  </span>
                  <X className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                </button>
              )}
            </div>

            {/* More Pairs Button */}
            <button
              type="button"
              onClick={() => setMorePairsOpen((v) => !v)}
              className={`h-12 px-3 sm:w-[132px] rounded-xl border flex items-center justify-between gap-2 shrink-0 transition ${
                morePairsOpen || category !== "all"
                  ? "bg-[#0B0D12] text-white border-[#0B0D12]"
                  : "bg-white border-[#E2E4EA] hover:border-[#0B0D12]/40 text-[#0B0D12]"
              }`}
            >
              <span className="hidden sm:flex flex-col text-left min-w-0">
                <span className="text-xs font-semibold leading-tight">More</span>
                <span
                  className={`text-[11px] leading-tight ${
                    morePairsOpen || category !== "all" ? "text-white/70" : "text-[#6B7280]"
                  }`}
                >
                  {allPairs.length} pairs
                </span>
              </span>
              <ChevronDown
                className={`w-4 h-4 shrink-0 transition-transform ${
                  morePairsOpen ? "rotate-180" : ""
                }`}
              />
            </button>
          </div>

          {/* More Pairs Popover (with xStocks / Crypto filter + search) */}
          {morePairsOpen && (
            <div className="absolute right-0 mt-2 w-full sm:w-80 rounded-2xl bg-white border border-[#E2E4EA] shadow-xl p-3 z-40 space-y-2.5">
              <div className="flex items-center gap-1.5">
                {(
                  [
                    ["all", "All"],
                    ["stock", "xStocks"],
                    ["crypto", "Crypto"],
                  ] as const
                ).map(([cat, label]) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition ${
                      category === cat
                        ? "bg-[#0B0D12] text-white"
                        : "bg-[#F3F4F6] text-[#525866] hover:text-[#0B0D12]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#8A909E] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={pairSearch}
                  onChange={(e) => setPairSearch(e.target.value)}
                  placeholder="Search Ink pairs..."
                  className="w-full h-8 pl-8 pr-3 rounded-lg bg-[#F8F9FA] border border-[#E6E7EC] text-xs text-[#0B0D12] placeholder:text-[#8A909E] focus:outline-none focus:border-[#0B0D12]"
                />
              </div>

              <div className="max-h-60 overflow-y-auto space-y-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setCategory("all");
                    handlePairChange("ALL");
                  }}
                  className={`w-full text-left px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-between ${
                    pairFilter === "ALL"
                      ? "bg-[#0B0D12] text-white"
                      : "text-[#374151] hover:bg-[#F3F4F6]"
                  }`}
                >
                  <span>Any pair</span>
                  <span className="text-[10px] opacity-70">{allPairs.length}</span>
                </button>
                {dropdownPairs.map((p) => (
                  <button
                    key={p.symbol}
                    type="button"
                    onClick={() => handlePairChange(p.symbol)}
                    className={`w-full text-left px-2.5 py-2 rounded-xl text-xs flex items-center justify-between gap-2 ${
                      pairFilter === p.symbol
                        ? "bg-emerald-50 text-emerald-900 font-semibold"
                        : "text-[#374151] hover:bg-[#F3F4F6]"
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <StockBadge symbol={p.symbol} size="xs" />
                      <span className="font-semibold">{p.ticker}</span>
                      <span className="text-[11px] text-[#8A909E] truncate">{p.name}</span>
                    </span>
                    {pairCounts[p.symbol] ? (
                      <span className="text-[10px] font-mono text-emerald-700 font-semibold">
                        {pairCounts[p.symbol]}
                      </span>
                    ) : null}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Results: Loading / Empty / Grid / List */}
        {loading && tokens.length === 0 ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="swiss-card rounded-2xl p-3 h-64 animate-pulse bg-white/70" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="swiss-card rounded-3xl p-10 sm:p-12 text-center space-y-4">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-700">
              Live Ink Mainnet · Uniswap V4 Bonding Curve
            </div>
            <h3 className="font-serif text-2xl sm:text-3xl text-[#0B0D12]">
              {tokens.length === 0 ? "No coins launched yet." : "No markets match this filter."}
            </h3>
            <p className="text-xs sm:text-sm text-[#525866] max-w-md mx-auto">
              {tokens.length === 0
                ? "Launch the first permissionless coin on Uniswap V4 paired with ETH, USDC, QUOTRON, or official Ink xStocks."
                : "Try resetting your filter or launch a new coin paired with this asset."}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <Link
                to={pairFilter !== "ALL" ? `/create?anchor=${pairFilter}` : "/create"}
                className="swiss-btn-primary inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-xs font-semibold"
              >
                <Plus className="w-4 h-4" />
                {pairFilter !== "ALL"
                  ? `Launch on ${getPairTicker(pairFilter)}`
                  : "Launch a token"}
              </Link>
              {(query || pairFilter !== "ALL" || category !== "all" || tab !== "top") && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setCategory("all");
                    setTab("top");
                    setSort("mcap");
                    handlePairChange("ALL");
                  }}
                  className="px-4 py-2.5 rounded-full bg-[#F3F4F6] hover:bg-[#E5E7EB] text-xs font-semibold text-[#0B0D12] transition"
                >
                  Reset filters
                </button>
              )}
            </div>
          </div>
        ) : viewMode === "grid" ? (
          <div
            aria-label="Markets grid"
            className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5"
          >
            {filtered.map((t) => (
              <div
                key={t.address}
                onClick={() => navigate(`/tokens/${t.address}`)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => e.key === "Enter" && navigate(`/tokens/${t.address}`)}
                className="swiss-card swiss-card-hover rounded-2xl p-2.5 sm:p-3 flex flex-col justify-between gap-3 cursor-pointer group"
              >
                <div className="relative aspect-square w-full rounded-xl overflow-hidden bg-[#F4F5F7] border border-[#ECEEF2] flex items-center justify-center">
                  {hasCustomImage(t.imageURI) ? (
                    <img
                      src={t.imageURI}
                      alt={t.symbol}
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                  ) : (
                    <TokenAvatar symbol={t.symbol} imageURI={t.imageURI} size="lg" />
                  )}
                  <span
                    title={`Paired with ${getPairTicker(t.anchorSymbol)}`}
                    className="absolute bottom-2 right-2 p-0.5 rounded-full bg-white/95 shadow-sm ring-1 ring-black/5"
                  >
                    <StockBadge symbol={t.anchorSymbol} size="sm" />
                  </span>
                  <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-white/90 backdrop-blur-xs text-[10px] font-mono font-semibold text-[#525866] border border-black/5">
                    {formatAge(t.createdAt)}
                  </span>
                  {isOfficialToken(t.address) && (
                    <OfficialTokenBadge className="absolute top-2 right-2" />
                  )}
                </div>

                <div className="px-0.5 pb-0.5 space-y-2">
                  <div className="flex items-start justify-between gap-1.5">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1 text-sm sm:text-base font-bold text-[#0B0D12] truncate">
                        <span className="truncate">${t.symbol}</span>
                        {isOfficialToken(t.address) && <OfficialTokenBadge compact />}
                      </div>
                      <div className="text-[11px] text-[#6B7280] truncate">
                        {t.name} · {getPairTicker(t.anchorSymbol)}
                      </div>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => toggleWatch(e, t.address)}
                        title={watchlist.includes(t.address.toLowerCase()) ? "Remove from watchlist" : "Add to watchlist"}
                        className={`p-1.5 rounded-lg transition ${
                          watchlist.includes(t.address.toLowerCase())
                            ? "text-amber-500 bg-amber-50"
                            : "text-[#8A909E] hover:text-amber-500 hover:bg-[#F3F4F6]"
                        }`}
                      >
                        <Star className={`w-3.5 h-3.5 ${watchlist.includes(t.address.toLowerCase()) ? "fill-amber-400" : ""}`} />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => copyAddr(e, t.address)}
                        title="Copy contract address"
                        className="p-1.5 rounded-lg text-[#8A909E] hover:text-[#0B0D12] hover:bg-[#F3F4F6] transition shrink-0"
                      >
                        {copiedId === t.address ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-[#F0F1F4] space-y-2">
                    <div className="flex items-end justify-between gap-2">
                      <div>
                        <div className="text-[10px] uppercase tracking-wider text-[#8A909E] font-medium">
                          MCAP
                        </div>
                        <div className="text-sm sm:text-base font-bold font-mono text-[#0B0D12] tracking-tight">
                          {formatUsd(t.fdvUsd)}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[10px] uppercase tracking-wider text-[#8A909E] font-medium">
                          24h Vol
                        </div>
                        <div className="text-xs font-mono font-semibold text-emerald-700">
                          {formatUsd(t.volume24hUsd)}
                        </div>
                      </div>
                    </div>

                    {(() => {
                      const lower = t.address.toLowerCase();
                      const isBonded =
                        lower === "0xe7d95af2a587407fcefc732c8755c3a693bf37e6" || t.fdvUsd >= 69000;
                      const curvePct = isBonded
                        ? 100
                        : Math.min(100, Math.max(0, ((t.fdvUsd - 4000) / (69000 - 4000)) * 100));
                      return (
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[10px] font-mono text-[#6B7280]">
                            <span>{isBonded ? "Bonded · Uniswap V4" : "Bonding curve"}</span>
                            <span className="font-semibold text-emerald-700">{curvePct.toFixed(1)}%</span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-[#ECEEF2] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-violet-600"
                              style={{ width: `${Math.max(3, curvePct)}%` }}
                            />
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div aria-label="Markets table" className="swiss-card rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#ECEEF2] text-[11px] font-semibold uppercase tracking-wider text-[#8A909E]">
                    <th className="py-3 pl-4 pr-2 w-8">#</th>
                    <th className="py-3 px-3">Market</th>
                    <th className="py-3 px-3">Pair</th>
                    <th className="py-3 px-3 text-right hidden md:table-cell">Price</th>
                    <th className="py-3 px-3 text-right">MCAP</th>
                    <th className="py-3 px-3 text-right">24h Vol</th>
                    <th className="py-3 px-3 text-right hidden sm:table-cell">Trades</th>
                    <th className="py-3 px-4 text-right hidden md:table-cell">Age</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F2F6] text-xs sm:text-sm">
                  {filtered.map((t, idx) => (
                    <tr
                      key={t.address}
                      onClick={() => navigate(`/tokens/${t.address}`)}
                      className="hover:bg-[#FAFAF8] cursor-pointer transition"
                    >
                      <td className="py-3 pl-4 pr-2 font-serif italic text-base text-[#8A909E]">
                        {idx + 1}
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <TokenAvatar symbol={t.symbol} imageURI={t.imageURI} size="sm" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 font-bold text-[#0B0D12] truncate">
                              <span className="truncate">${t.symbol}</span>
                              {isOfficialToken(t.address) && <OfficialTokenBadge />}
                            </div>
                            <div className="text-[11px] text-[#6B7280] truncate max-w-[140px] sm:max-w-[200px]">
                              {t.name}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#374151]">
                          <StockBadge symbol={t.anchorSymbol} size="xs" />
                          {getPairTicker(t.anchorSymbol)}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-xs text-[#525866] hidden md:table-cell">
                        {formatPrice(t.priceUsd)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-[#0B0D12]">
                        {formatUsd(t.fdvUsd)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-semibold text-emerald-700">
                        {formatUsd(t.volume24hUsd)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-[#525866] hidden sm:table-cell">
                        {t.tradeCount}
                      </td>
                      <td className="py-3 px-4 text-right hidden md:table-cell">
                        <div className="inline-flex items-center gap-2">
                          <span className="font-mono text-xs text-[#6B7280]">
                            {formatAge(t.createdAt)}
                          </span>
                          <a
                            href={`${explorerUrl}/token/${t.address}`}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="p-1 rounded-md text-[#8A909E] hover:text-[#0B0D12]"
                            title="View on Ink Explorer"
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
          </div>
        )}
      </section>
    </div>
  );
}
