import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Copy,
  Check,
  ExternalLink,
  ArrowLeftRight,
  Loader2,
  Droplets,
  TrendingUp,
  History,
  Coins,
  RefreshCw,
} from "lucide-react";
import type { Address } from "viem";
import type { TokenItem } from "../hooks/useLaunchpadData";
import { StockBadge, TokenAvatar, formatUsd, shortAddr } from "./Brand";

interface WalletErc20Holding {
  address: string;
  symbol: string;
  name: string;
  decimals: number;
  balance: number;
  priceUsd: number;
  valueUsd: number;
  iconUrl?: string;
  isNative?: boolean;
}

interface WalletTxItem {
  hash: string;
  method: string;
  timestamp: string;
  valueEth: number;
  status: string;
  toAddr?: string;
}

interface LpPoolRow {
  tokenId: bigint;
  symbol0: string;
  symbol1: string;
  fee: number;
  isFull: boolean;
  liquidity: bigint;
}

interface PortfolioOverviewPanelProps {
  userAddress: Address;
  ethBalance: number;
  ethPriceUsd: number;
  lpPositions: LpPoolRow[];
  createdTokens: TokenItem[];
  launchpadHoldingsUsd: number;
  claimableFeesUsd?: number;
  onJumpToTab?: (tab: "created" | "holdings") => void;
}

function fmtTinyUsd(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "$0.00";
  if (n >= 1) return formatUsd(n);
  if (n >= 0.001) return `$${n.toFixed(5)}`;
  if (n >= 0.000001) return `$${n.toFixed(7)}`;
  return `$${n.toExponential(2)}`;
}

export function PortfolioOverviewPanel({
  userAddress,
  ethBalance,
  ethPriceUsd,
  lpPositions,
  createdTokens,
  launchpadHoldingsUsd,
  claimableFeesUsd = 0,
}: PortfolioOverviewPanelProps) {
  const navigate = useNavigate();

  const [chartRange, setChartRange] = useState<"24H" | "7D" | "30D" | "ALL">("24H");
  const [innerTab, setInnerTab] = useState<"holdings" | "history" | "tokens">("holdings");
  const [erc20s, setErc20s] = useState<WalletErc20Holding[]>([]);
  const [txs, setTxs] = useState<WalletTxItem[]>([]);
  const [loadingTokens, setLoadingTokens] = useState(false);
  const [loadingTxs, setLoadingTxs] = useState(false);
  const [copiedAddr, setCopiedAddr] = useState<string | null>(null);

  const loadBlockscoutData = async () => {
    if (!userAddress) return;
    setLoadingTokens(true);
    setLoadingTxs(true);

    // 1) Fetch ALL ERC-20 tokens on Ink Mainnet for this wallet via Blockscout v2
    try {
      const r = await fetch(
        `https://explorer.inkonchain.com/api/v2/addresses/${userAddress}/tokens?type=ERC-20`,
        { headers: { Accept: "application/json" } }
      );
      if (r.ok) {
        const d = await r.json();
        const parsed: WalletErc20Holding[] = (d.items || [])
          .map((it: any) => {
            const tk = it.token || {};
            const dec = Number(tk.decimals || 18);
            const rawVal = Number(it.value || 0);
            const bal = rawVal / Math.pow(10, dec);
            const priceUsd = Number(tk.exchange_rate || 0);
            const valueUsd = bal * priceUsd;
            return {
              address: String(tk.address || ""),
              symbol: String(tk.symbol || "ERC20"),
              name: String(tk.name || tk.symbol || "Token"),
              decimals: dec,
              balance: bal,
              priceUsd,
              valueUsd,
              iconUrl: tk.icon_url || undefined,
            };
          })
          .filter((x: WalletErc20Holding) => x.balance > 0 && x.address);
        setErc20s(parsed);
      }
    } catch {
      // ignore network error
    } finally {
      setLoadingTokens(false);
    }

    // 2) Fetch recent wallet transactions on Ink Mainnet via Blockscout v2
    try {
      const r = await fetch(
        `https://explorer.inkonchain.com/api/v2/addresses/${userAddress}/transactions`,
        { headers: { Accept: "application/json" } }
      );
      if (r.ok) {
        const d = await r.json();
        const parsed: WalletTxItem[] = (d.items || []).slice(0, 15).map((tx: any) => ({
          hash: String(tx.hash || ""),
          method: String(tx.method || (tx.tx_types?.[0] || "transfer")).replace(/_/g, " "),
          timestamp: String(tx.timestamp || ""),
          valueEth: Number(tx.value || 0) / 1e18,
          status: String(tx.status || "ok"),
          toAddr: tx.to?.hash ? String(tx.to.hash) : undefined,
        }));
        setTxs(parsed);
      }
    } catch {
      // ignore
    } finally {
      setLoadingTxs(false);
    }
  };

  useEffect(() => {
    loadBlockscoutData();
  }, [userAddress]);

  const ethUsd = ethBalance * (ethPriceUsd || 0);

  const allHoldings = useMemo<WalletErc20Holding[]>(() => {
    const list: WalletErc20Holding[] = [
      {
        address: "native",
        symbol: "ETH",
        name: "Ether",
        decimals: 18,
        balance: ethBalance,
        priceUsd: ethPriceUsd || 0,
        valueUsd: ethUsd,
        isNative: true,
      },
      ...erc20s,
    ];
    return list.sort((a, b) => b.valueUsd - a.valueUsd || b.balance - a.balance);
  }, [ethBalance, ethPriceUsd, ethUsd, erc20s]);

  const erc20TotalUsd = useMemo(
    () => erc20s.reduce((sum, x) => sum + (Number.isFinite(x.valueUsd) ? x.valueUsd : 0), 0),
    [erc20s]
  );

  const totalBalanceUsd = ethUsd + Math.max(erc20TotalUsd, launchpadHoldingsUsd);
  const positionValueUsd = launchpadHoldingsUsd;
  const positionValueEth = ethPriceUsd > 0 ? positionValueUsd / ethPriceUsd : 0;
  const feesOwedEth = ethPriceUsd > 0 ? claimableFeesUsd / ethPriceUsd : 0;

  const nowLabel = useMemo(() => {
    try {
      return new Intl.DateTimeFormat("en-GB", {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date());
    } catch {
      return "Now";
    }
  }, [totalBalanceUsd]);

  const copyAddr = (addr: string) => {
    navigator.clipboard.writeText(addr);
    setCopiedAddr(addr);
    setTimeout(() => setCopiedAddr(null), 1500);
  };

  return (
    <div className="space-y-5">
      {/* 1) PORTFOLIO HERO SUMMARY + BALANCE CHART */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Total Balance & 4-metric Grid */}
        <div className="lg:col-span-5 bg-white rounded-3xl border border-[#E5E7EB] p-5 sm:p-6 shadow-2xs flex flex-col justify-between gap-5">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-mono uppercase tracking-widest text-[#6B7280]">
                PORTFOLIO · TOTAL BALANCE
              </span>
              <button
                type="button"
                onClick={loadBlockscoutData}
                title="Refresh Ink portfolio"
                className="p-1.5 rounded-lg border border-[#E5E7EB] text-[#6B7280] hover:text-[#0B0D12] hover:bg-[#F3F4F6] transition"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingTokens ? "animate-spin" : ""}`} />
              </button>
            </div>

            <div className="mt-2 flex items-baseline gap-2.5">
              <span className="text-4xl sm:text-5xl font-bold font-mono tracking-tight text-[#0B0D12] tabular-nums">
                {formatUsd(totalBalanceUsd)}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-mono font-semibold text-emerald-700">
                {chartRange}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-4 border-t border-[#F0F1F4]">
            <div className="rounded-2xl bg-[#F8F9FA] border border-[#ECEEF2] p-3">
              <div className="text-[10px] font-mono uppercase tracking-wider text-[#6B7280]">
                POSITION VALUE
              </div>
              <div className="mt-1 text-lg font-bold font-mono text-[#0B0D12] tabular-nums">
                {formatUsd(positionValueUsd)}
              </div>
              <div className="text-[11px] font-mono text-[#6B7280] tabular-nums">
                {positionValueEth.toFixed(4)} ETH
              </div>
            </div>

            <div className="rounded-2xl bg-[#F8F9FA] border border-[#ECEEF2] p-3">
              <div className="text-[10px] font-mono uppercase tracking-wider text-[#6B7280]">
                POOLS
              </div>
              <div className="mt-1 text-lg font-bold font-mono text-[#0B0D12] tabular-nums">
                {lpPositions.length}
              </div>
              <div className="text-[11px] font-mono text-[#6B7280]">
                Active LP
              </div>
            </div>

            <div className="rounded-2xl bg-[#F8F9FA] border border-[#ECEEF2] p-3">
              <div className="text-[10px] font-mono uppercase tracking-wider text-[#6B7280]">
                FEES OWED
              </div>
              <div className="mt-1 text-lg font-bold font-mono text-emerald-700 tabular-nums">
                {formatUsd(claimableFeesUsd)}
              </div>
              <div className="text-[11px] font-mono text-[#6B7280] tabular-nums">
                {feesOwedEth.toFixed(4)} ETH
              </div>
            </div>

            <div className="rounded-2xl bg-[#F8F9FA] border border-[#ECEEF2] p-3">
              <div className="text-[10px] font-mono uppercase tracking-wider text-[#6B7280]">
                WALLET ETH
              </div>
              <div className="mt-1 text-lg font-bold font-mono text-[#0B0D12] tabular-nums">
                {formatUsd(ethUsd)}
              </div>
              <div className="text-[11px] font-mono text-[#6B7280] tabular-nums">
                {ethBalance.toFixed(4)} ETH
              </div>
            </div>
          </div>
        </div>

        {/* Right: Interactive Balance Chart (24H / 7D / 30D / ALL) */}
        <div className="lg:col-span-7 bg-white rounded-3xl border border-[#E5E7EB] p-5 sm:p-6 shadow-2xs flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-2xl font-bold font-mono text-[#0B0D12] tabular-nums">
                {formatUsd(totalBalanceUsd)}
              </div>
              <div className="text-xs font-mono text-[#6B7280]">Now · Ink Mainnet (57073)</div>
            </div>
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#F3F4F6] border border-[#E5E7EB]">
              {(["24H", "7D", "30D", "ALL"] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setChartRange(r)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-semibold transition ${
                    chartRange === r
                      ? "bg-[#0B0D12] text-white"
                      : "text-[#525866] hover:text-[#0B0D12]"
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>

          {/* Clean Flat-Line / Live Snapshot SVG Chart */}
          <div className="relative h-40 w-full rounded-2xl bg-[#F9FAFB] border border-[#ECEEF2] flex flex-col items-center justify-center overflow-hidden px-4">
            <svg viewBox="0 0 400 100" className="w-full h-24 overflow-visible" preserveAspectRatio="none">
              <defs>
                <linearGradient id="meridianPortGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#059669" stopOpacity="0.18" />
                  <stop offset="100%" stopColor="#059669" stopOpacity="0.0" />
                </linearGradient>
              </defs>
              <line x1="0" y1="50" x2="400" y2="50" stroke="#E5E7EB" strokeDasharray="4 4" strokeWidth="1" />
              <path
                d="M 0 50 L 400 50 L 400 100 L 0 100 Z"
                fill="url(#meridianPortGrad)"
              />
              <path
                d="M 0 50 L 400 50"
                fill="none"
                stroke="#059669"
                strokeWidth="2"
              />
              <circle cx="200" cy="50" r="4.5" fill="#059669" />
              <circle cx="200" cy="50" r="9" fill="#059669" fillOpacity="0.18" />
            </svg>
            <div className="text-[11px] font-mono text-[#6B7280] mt-1">{nowLabel}</div>
          </div>
        </div>
      </section>

      {/* 2) TABS: ACTIVE HOLDINGS / HISTORY / YOUR TOKENS & FEES */}
      <section className="bg-white rounded-3xl border border-[#E5E7EB] p-5 sm:p-6 shadow-2xs space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setInnerTab("holdings")}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-mono font-semibold uppercase tracking-wide transition ${
              innerTab === "holdings"
                ? "bg-[#0B0D12] text-white"
                : "bg-[#F3F4F6] text-[#525866] hover:text-[#0B0D12]"
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" />
            Active Holdings
          </button>
          <button
            type="button"
            onClick={() => setInnerTab("history")}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-mono font-semibold uppercase tracking-wide transition ${
              innerTab === "history"
                ? "bg-[#0B0D12] text-white"
                : "bg-[#F3F4F6] text-[#525866] hover:text-[#0B0D12]"
            }`}
          >
            <History className="w-3.5 h-3.5" />
            History
          </button>
          <button
            type="button"
            onClick={() => setInnerTab("tokens")}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-mono font-semibold uppercase tracking-wide transition ${
              innerTab === "tokens"
                ? "bg-[#0B0D12] text-white"
                : "bg-[#F3F4F6] text-[#525866] hover:text-[#0B0D12]"
            }`}
          >
            <Coins className="w-3.5 h-3.5" />
            Your Tokens &amp; Fees ({createdTokens.length})
          </button>
        </div>

        {innerTab === "holdings" && (
          <div className="space-y-5">
            {/* Profit & Loss Box */}
            <div className="rounded-2xl bg-[#F8F9FA] border border-[#ECEEF2] p-4 sm:p-5">
              <div className="text-[11px] font-mono uppercase tracking-widest text-emerald-700 font-semibold">
                PROFIT AND LOSS
              </div>
              {launchpadHoldingsUsd > 0 ? (
                <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <div className="text-2xl font-bold font-mono text-[#0B0D12]">
                      {formatUsd(launchpadHoldingsUsd)}
                    </div>
                    <div className="text-xs text-[#6B7280]">
                      Active launch-token exposure on Ink Mainnet
                    </div>
                  </div>
                  <Link
                    to="/tokens"
                    className="text-xs font-semibold text-emerald-700 hover:underline"
                  >
                    Browse launches →
                  </Link>
                </div>
              ) : (
                <p className="mt-3 text-xs text-[#6B7280] text-center py-4 max-w-md mx-auto leading-relaxed">
                  No launch-token trades from this wallet since tracking began. Buy or sell a launch and it will show here within about a minute.
                </p>
              )}
            </div>

            {/* Active Holdings Table (ALL Ink Tokens + Native ETH + 1-click SWAP) */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-mono uppercase tracking-widest text-[#0B0D12] font-semibold">
                  ACTIVE HOLDINGS ({allHoldings.length})
                </span>
                {loadingTokens && (
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[#6B7280]">
                    <Loader2 className="w-3 h-3 animate-spin" /> Syncing Ink wallet…
                  </span>
                )}
              </div>

              <div className="rounded-2xl border border-[#E5E7EB] overflow-hidden">
                <div className="grid grid-cols-12 px-4 py-2.5 bg-[#F9FAFB] border-b border-[#E5E7EB] text-[10px] font-mono uppercase tracking-wider text-[#6B7280]">
                  <div className="col-span-6">TOKEN</div>
                  <div className="col-span-3 text-right">VALUE</div>
                  <div className="col-span-3 text-right">ACTION</div>
                </div>

                <div className="divide-y divide-[#F0F1F4]">
                  {allHoldings.map((h) => (
                    <div
                      key={h.address}
                      className="grid grid-cols-12 items-center px-4 py-3 hover:bg-[#F9FAFB]/80 transition gap-2"
                    >
                      <div className="col-span-6 flex items-center gap-2.5 min-w-0">
                        {h.iconUrl ? (
                          <img
                            src={h.iconUrl}
                            alt={h.symbol}
                            className="w-8 h-8 rounded-full border border-[#E5E7EB] object-cover shrink-0 bg-white"
                          />
                        ) : h.isNative ? (
                          <StockBadge symbol="ETH" size="sm" />
                        ) : (
                          <TokenAvatar symbol={h.symbol} size="sm" />
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-bold text-sm text-[#0B0D12] truncate">{h.symbol}</span>
                            <span className="text-xs text-[#6B7280] truncate hidden sm:inline">{h.name}</span>
                          </div>
                          {h.isNative ? (
                            <div className="text-[11px] font-mono text-[#6B7280]">
                              native · {h.balance.toFixed(4)} ETH
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => copyAddr(h.address)}
                              className="inline-flex items-center gap-1 text-[11px] font-mono text-[#6B7280] hover:text-[#0B0D12] transition"
                            >
                              {copiedAddr === h.address ? (
                                <Check className="w-3 h-3 text-emerald-600" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              {shortAddr(h.address)}
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="col-span-3 text-right">
                        <div className="font-mono font-bold text-sm text-emerald-700 tabular-nums">
                          {h.valueUsd > 0 ? fmtTinyUsd(h.valueUsd) : `${h.balance < 0.001 ? h.balance.toExponential(2) : h.balance.toFixed(4)}`}
                        </div>
                        {h.valueUsd > 0 && !h.isNative && (
                          <div className="text-[10px] font-mono text-[#6B7280] tabular-nums">
                            {h.balance < 0.001 ? h.balance.toExponential(2) : h.balance.toFixed(4)}
                          </div>
                        )}
                      </div>

                      <div className="col-span-3 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            navigate(h.isNative ? "/swap" : `/swap?from=${h.address}`)
                          }
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0B0D12] text-white text-[11px] font-mono font-semibold hover:bg-[#1F2430] transition"
                        >
                          <ArrowLeftRight className="w-3 h-3" />
                          SWAP
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {innerTab === "history" && (
          <div className="space-y-3">
            {loadingTxs ? (
              <div className="py-10 flex items-center justify-center gap-2 text-xs font-mono text-[#6B7280]">
                <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
                Loading Ink Mainnet transactions…
              </div>
            ) : txs.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#6B7280]">
                No transactions found on Ink Mainnet for this wallet yet.
              </div>
            ) : (
              <div className="rounded-2xl border border-[#E5E7EB] divide-y divide-[#F0F1F4] overflow-hidden">
                {txs.map((tx) => (
                  <div
                    key={tx.hash}
                    className="px-4 py-3 flex items-center justify-between gap-3 text-xs hover:bg-[#F9FAFB]"
                  >
                    <div className="min-w-0">
                      <div className="font-mono font-semibold text-[#0B0D12] capitalize truncate">
                        {tx.method}
                      </div>
                      <div className="text-[11px] font-mono text-[#6B7280]">
                        {tx.timestamp ? new Date(tx.timestamp).toLocaleString() : shortAddr(tx.hash)}
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      {tx.valueEth > 0 && (
                        <span className="font-mono font-semibold text-[#0B0D12]">
                          {tx.valueEth.toFixed(4)} ETH
                        </span>
                      )}
                      <a
                        href={`https://explorer.inkonchain.com/tx/${tx.hash}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#E5E7EB] font-mono text-[11px] text-[#525866] hover:text-[#0B0D12]"
                      >
                        {shortAddr(tx.hash)}
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {innerTab === "tokens" && (
          <div className="space-y-3">
            {createdTokens.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <p className="text-xs text-[#6B7280]">
                  You haven&apos;t launched any tokens on MERIDIAN yet.
                </p>
                <Link
                  to="/create"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B0D12] text-white text-xs font-semibold"
                >
                  Launch a V4 Token →
                </Link>
              </div>
            ) : (
              <div className="rounded-2xl border border-[#E5E7EB] divide-y divide-[#F0F1F4] overflow-hidden">
                {createdTokens.map((tk) => (
                  <div
                    key={tk.address}
                    className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#F9FAFB]"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <TokenAvatar symbol={tk.symbol} imageURI={tk.imageURI} size="sm" />
                      <div className="min-w-0">
                        <div className="font-semibold text-sm text-[#0B0D12] truncate">
                          ${tk.symbol} <span className="text-xs font-normal text-[#6B7280]">{tk.name}</span>
                        </div>
                        <div className="text-[11px] font-mono text-[#6B7280]">
                          MCAP {formatUsd(tk.fdvUsd)} · 24h Vol {formatUsd(tk.volume24hUsd)}
                        </div>
                      </div>
                    </div>
                    <Link
                      to={`/token/${tk.address}`}
                      className="px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold shrink-0"
                    >
                      Manage →
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* 3) YOUR POOLS CARD */}
      <section className="bg-white rounded-3xl border border-[#E5E7EB] p-5 sm:p-6 shadow-2xs space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Droplets className="w-4 h-4 text-emerald-600" />
            <span className="text-xs font-mono font-bold uppercase tracking-widest text-[#0B0D12]">
              YOUR POOLS
            </span>
          </div>
          <Link
            to="/pools"
            className="text-xs font-semibold text-emerald-700 hover:underline"
          >
            Browse pools →
          </Link>
        </div>

        <div className="rounded-2xl border border-[#E5E7EB] overflow-hidden">
          <div className="grid grid-cols-12 px-4 py-2.5 bg-[#F9FAFB] border-b border-[#E5E7EB] text-[10px] font-mono uppercase tracking-wider text-[#6B7280]">
            <div className="col-span-5">POOL</div>
            <div className="col-span-3 text-right">FEE TIER</div>
            <div className="col-span-2 text-right">RANGE</div>
            <div className="col-span-2 text-right">STATUS</div>
          </div>

          {lpPositions.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#6B7280]">
              Nothing provided yet.{" "}
              <Link to="/pools" className="font-semibold text-emerald-700 hover:underline">
                Browse pools
              </Link>
            </div>
          ) : (
            <div className="divide-y divide-[#F0F1F4]">
              {lpPositions.map((pos) => (
                <div
                  key={pos.tokenId.toString()}
                  className="grid grid-cols-12 items-center px-4 py-3 text-xs hover:bg-[#F9FAFB]"
                >
                  <div className="col-span-5 font-semibold text-[#0B0D12]">
                    {pos.symbol0} / {pos.symbol1}{" "}
                    <span className="text-[10px] font-mono text-[#6B7280]">#{pos.tokenId.toString()}</span>
                  </div>
                  <div className="col-span-3 text-right font-mono text-[#525866]">
                    {(pos.fee / 10000).toFixed(2)}%
                  </div>
                  <div className="col-span-2 text-right font-mono text-[#525866]">
                    {pos.isFull ? "Full" : "Custom"}
                  </div>
                  <div className="col-span-2 text-right">
                    <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[10px] font-mono font-semibold text-emerald-700">
                      {pos.liquidity > 0n ? "Active" : "Empty"}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
