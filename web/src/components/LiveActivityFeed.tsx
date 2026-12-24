import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowDownLeft, ArrowUpRight, ExternalLink, RefreshCw } from "lucide-react";
import { decodeEventLog, formatEther, formatUnits, parseAbiItem } from "viem";
import { TokenAvatar, OfficialTokenBadge, isOfficialToken, formatUsd } from "./Brand";
import { getAnchorDecimals, getPairTicker } from "../config/stocks";
import { useWallet } from "../context/WalletContext";
import { useLanguage } from "../context/LanguageContext";
import type { AnchorMarketItem, TokenItem } from "../hooks/useLaunchpadData";

const V3_SWAP_EVENT = parseAbiItem(
  "event Swap(address indexed sender, address indexed recipient, int256 amount0, int256 amount1, uint160 sqrtPriceX96, uint128 liquidity, int24 tick)"
);

export interface ActivityTrade {
  key: string;
  txHash: string;
  tokenAddress: string;
  tokenName: string;
  tokenSymbol: string;
  tokenImageURI: string;
  anchorSymbol: string;
  isBuy: boolean;
  trader: string;
  anchorAmount: number;
  tokenAmount: number;
  usdValue: number;
  timestamp: number;
}

const activityCache = new Map<string, { ts: number; items: ActivityTrade[] }>();
const CACHE_TTL = 15_000;

function formatCompactTokens(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "0";
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}K`;
  return n.toFixed(2);
}

function formatAnchorQty(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "0";
  if (n >= 1000) return n.toLocaleString(undefined, { maximumFractionDigits: 1 });
  if (n >= 1) return n.toFixed(3).replace(/0+$/, "").replace(/\.$/, "");
  if (n >= 0.001) return n.toFixed(4).replace(/0+$/, "").replace(/\.$/, "");
  return n.toFixed(6).replace(/0+$/, "").replace(/\.$/, "");
}

function timeAgo(tsSec: number): string {
  const diff = Math.max(0, Math.floor(Date.now() / 1000) - tsSec);
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

function shortAddr(addr: string): string {
  if (!addr || addr.length < 10) return addr;
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

function decodePoolSwap(
  token: TokenItem,
  anchorPriceUsd: number,
  txHash: string,
  logIdx: number | string,
  trader: string,
  amount0: bigint,
  amount1: bigint,
  timestamp: number
): ActivityTrade {
  const tokenIs0 = token.address.toLowerCase() < token.anchorToken.toLowerCase();
  const tokenDelta = tokenIs0 ? amount0 : amount1;
  const anchorDelta = tokenIs0 ? amount1 : amount0;
  // In Uniswap V4 Swap events, negative tokenDelta means tokens left the pool -> BUY
  const isBuy = tokenDelta < 0n;
  const absTok = tokenDelta < 0n ? -tokenDelta : tokenDelta;
  const absAnc = anchorDelta < 0n ? -anchorDelta : anchorDelta;
  const aDec = getAnchorDecimals(token.anchorSymbol);
  const tokenAmount = Number(formatEther(absTok));
  const anchorAmount = Number(formatUnits(absAnc, aDec));
  const derivedAnchorUsd =
    anchorPriceUsd > 0
      ? anchorPriceUsd
      : token.spotPriceAnchor > 0
        ? token.priceUsd / token.spotPriceAnchor
        : 0;
  const usdValue = anchorAmount * derivedAnchorUsd;

  return {
    key: `${token.pool.toLowerCase()}-${txHash}-${logIdx}`,
    txHash,
    tokenAddress: token.address,
    tokenName: token.name,
    tokenSymbol: token.symbol,
    tokenImageURI: token.imageURI,
    anchorSymbol: token.anchorSymbol,
    isBuy,
    trader,
    anchorAmount,
    tokenAmount,
    usdValue,
    timestamp,
  };
}

export function LiveActivityFeed({
  tokens,
  anchors,
  explorerUrl,
}: {
  tokens: TokenItem[];
  anchors: AnchorMarketItem[];
  explorerUrl: string;
}) {
  const { publicClient, selectedChainId } = useWallet();
  const anchorPriceMap = useMemo(() => {
    const m = new Map<string, number>();
    for (const a of anchors) {
      m.set(a.address.toLowerCase(), a.priceUsd);
      m.set(a.symbol.toUpperCase(), a.priceUsd);
    }
    return m;
  }, [anchors]);
  const cacheKey = `${selectedChainId}-${tokens.map((t) => t.address.toLowerCase()).join(",")}`;

  const [trades, setTrades] = useState<ActivityTrade[]>(() => activityCache.get(cacheKey)?.items || []);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState<"all" | "buy" | "sell">("all");
  const [expanded, setExpanded] = useState(false);

  const fetchActivity = useCallback(
    async (force = false) => {
      if (tokens.length === 0) return;
      const cached = activityCache.get(cacheKey);
      if (!force && cached && Date.now() - cached.ts < CACHE_TTL) {
        setTrades(cached.items);
        return;
      }

      setLoading(true);
      try {
        // Prioritize most-active / newest pools
        const rankedTokens = [...tokens].sort(
          (a, b) =>
            (b.volume24hUsd || 0) - (a.volume24hUsd || 0) ||
            (b.tradeCount || 0) - (a.tradeCount || 0) ||
            b.createdAt - a.createdAt
        );
        const poolsToScan = rankedTokens.slice(0, 12);
        const topExplorerPools = rankedTokens.slice(0, 5);
        const tokenByPool = new Map(poolsToScan.map((t) => [t.pool.toLowerCase(), t]));
        const byKey = new Map<string, ActivityTrade>();

        const getAnchorUsd = (token: TokenItem) =>
          token.anchorPriceUsd ||
          anchorPriceMap.get(token.anchorToken.toLowerCase()) ||
          anchorPriceMap.get(token.anchorSymbol.toUpperCase()) ||
          0;

        // Run top-5 Blockscout history + ONE batched RPC eth_getLogs across all pools in parallel
        await Promise.all([
          ...topExplorerPools.map(async (token) => {
            const anchorUsd = getAnchorUsd(token);
            try {
              const res = await fetch(
                `https://explorer.inkonchain.com/api/v2/addresses/${token.pool}/logs`
              );
              if (res.ok) {
                const json = await res.json();
                for (const item of json.items || []) {
                  try {
                    const topics = (item.topics || []).filter(Boolean);
                    if (topics.length === 0) continue;
                    const decoded = decodeEventLog({
                      abi: [V3_SWAP_EVENT],
                      data: item.data,
                      topics: topics as [`0x${string}`, ...`0x${string}`[]],
                    });
                    const txHash = String(item.transaction_hash || "");
                    if (!txHash) continue;
                    const ts = item.block_timestamp
                      ? Math.floor(Date.parse(item.block_timestamp) / 1000)
                      : Math.floor(Date.now() / 1000);
                    const trade = decodePoolSwap(
                      token,
                      anchorUsd,
                      txHash,
                      item.index ?? 0,
                      String(decoded.args.recipient ?? decoded.args.sender ?? ""),
                      decoded.args.amount0 ?? 0n,
                      decoded.args.amount1 ?? 0n,
                      ts
                    );
                    byKey.set(trade.key, trade);
                  } catch {}
                }
              }
            } catch {}
          }),
          (async () => {
            try {
              const latestBlock = await publicClient.getBlockNumber();
              const fromBlock = latestBlock > 950n ? latestBlock - 950n : 0n;
              const logs = await publicClient.getLogs({
                address: poolsToScan.map((t) => t.pool),
                event: V3_SWAP_EVENT,
                fromBlock,
                toBlock: latestBlock,
              });
              const nowSec = Math.floor(Date.now() / 1000);
              for (const l of logs) {
                const poolLower = String(l.address || "").toLowerCase();
                const token = tokenByPool.get(poolLower);
                if (!token) continue;
                const k = `${poolLower}-${l.transactionHash}-${l.logIndex ?? 0}`;
                if (byKey.has(k)) continue;
                const trade = decodePoolSwap(
                  token,
                  getAnchorUsd(token),
                  l.transactionHash,
                  l.logIndex ?? 0,
                  String(l.args.recipient ?? l.args.sender ?? ""),
                  l.args.amount0 ?? 0n,
                  l.args.amount1 ?? 0n,
                  nowSec
                );
                byKey.set(trade.key, trade);
              }
            } catch {}
          })(),
        ]);

        const sorted = Array.from(byKey.values())
          .sort((a, b) => b.timestamp - a.timestamp)
          .slice(0, 30);

        activityCache.set(cacheKey, { ts: Date.now(), items: sorted });
        setTrades(sorted);
      } finally {
        setLoading(false);
      }
    },
    [tokens, cacheKey, publicClient]
  );

  useEffect(() => {
    fetchActivity(false);
    const id = setInterval(() => fetchActivity(true), 25_000);
    return () => clearInterval(id);
  }, [fetchActivity]);

  const filtered = useMemo(() => {
    if (filter === "buy") return trades.filter((t) => t.isBuy);
    if (filter === "sell") return trades.filter((t) => !t.isBuy);
    return trades;
  }, [trades, filter]);

  const visible = expanded ? filtered.slice(0, 20) : filtered.slice(0, 6);

  const { t } = useLanguage();
  if (tokens.length === 0) return null;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h2 className="font-serif text-2xl sm:text-3xl text-[#0B0D12] tracking-tight">
            {t("Live activity", "实时链上动态")}
          </h2>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200/80 text-[10px] font-bold uppercase tracking-wider text-emerald-700">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            {t("On-chain", "链上实时")}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex items-center p-0.5 rounded-full bg-[#F3F4F6] border border-[#E6E7EC]">
            {(
              [
                { id: "all", label: t("All", "全部") },
                { id: "buy", label: t("Buys", "买入") },
                { id: "sell", label: t("Sells", "卖出") },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1 rounded-full text-xs font-semibold transition ${
                  filter === tab.id
                    ? "bg-white text-[#0B0D12] shadow-2xs"
                    : "text-[#6B7280] hover:text-[#0B0D12]"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => fetchActivity(true)}
            disabled={loading}
            aria-label="Refresh activity"
            className="w-8 h-8 rounded-full bg-white border border-[#E6E7EC] hover:border-[#0B0D12]/30 flex items-center justify-center text-[#525866] hover:text-[#0B0D12] transition disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      <div className="swiss-card rounded-2xl overflow-hidden">
        {visible.length === 0 ? (
          <div className="px-5 py-8 text-center text-xs text-[#6B7280]">
            {loading
              ? "Loading live swaps from Ink Mainnet..."
              : `No ${filter === "all" ? "" : filter + " "}swaps recorded yet.`}
          </div>
        ) : (
          <div className="divide-y divide-[#F0F1F4]">
            {visible.map((t) => (
              <div
                key={t.key}
                className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-[#FAFAF8] transition"
              >
                {/* Left: Buy/Sell Pill + Token */}
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider shrink-0 ${
                      t.isBuy
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200/80"
                        : "bg-rose-50 text-rose-700 border border-rose-200/80"
                    }`}
                  >
                    {t.isBuy ? (
                      <ArrowDownLeft className="w-3 h-3" />
                    ) : (
                      <ArrowUpRight className="w-3 h-3" />
                    )}
                    {t.isBuy ? "Buy" : "Sell"}
                  </span>

                  <Link
                    to={`/tokens/${t.tokenAddress}`}
                    className="flex items-center gap-2.5 min-w-0 group"
                  >
                    <TokenAvatar
                      symbol={t.tokenSymbol}
                      imageURI={t.tokenImageURI}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs sm:text-sm font-semibold text-[#0B0D12] group-hover:text-[#059669] transition truncate">
                          ${t.tokenSymbol}
                        </span>
                        {isOfficialToken(t.tokenAddress) && <OfficialTokenBadge compact />}
                        <span className="text-[11px] font-mono text-[#8A909E] hidden sm:inline">
                          / {getPairTicker(t.anchorSymbol)}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-[#6B7280] truncate">
                        {formatCompactTokens(t.tokenAmount)} ${t.tokenSymbol}
                        <span className="mx-1.5 text-[#D1D5DB]">·</span>
                        {shortAddr(t.trader)}
                      </div>
                    </div>
                  </Link>
                </div>

                {/* Right: USD + Anchor Value + Time + Tx Link */}
                <div className="flex items-center gap-3 shrink-0 text-right">
                  <div>
                    <div
                      className={`text-xs sm:text-sm font-mono font-semibold ${
                        t.isBuy ? "text-[#059669]" : "text-rose-600"
                      }`}
                    >
                      {t.usdValue > 0 ? formatUsd(t.usdValue) : `${formatAnchorQty(t.anchorAmount)} ${getPairTicker(t.anchorSymbol)}`}
                    </div>
                    <div className="text-[11px] font-mono text-[#6B7280]">
                      {formatAnchorQty(t.anchorAmount)} {getPairTicker(t.anchorSymbol)}
                      <span className="mx-1 text-[#D1D5DB]">·</span>
                      {timeAgo(t.timestamp)}
                    </div>
                  </div>

                  <a
                    href={`${explorerUrl}/tx/${t.txHash}`}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="View transaction on Ink Explorer"
                    className="w-7 h-7 rounded-lg bg-[#F8F9FA] hover:bg-[#EFEFF2] border border-[#E6E7EC] flex items-center justify-center text-[#6B7280] hover:text-[#0B0D12] transition"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}

        {filtered.length > 6 && (
          <div className="border-t border-[#F0F1F4] px-4 py-2.5 text-center bg-[#FAFAF8]/60">
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="text-xs font-semibold text-[#525866] hover:text-[#0B0D12] transition"
            >
              {expanded ? "Show less" : `Show more (${Math.min(filtered.length, 20)} swaps)`}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
