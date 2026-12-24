import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import * as hl from "@nktkas/hyperliquid";
import {
  createChart,
  CandlestickSeries,
  HistogramSeries,
  ColorType,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from "lightweight-charts";
import {
  Activity,
  ArrowUpRight,
  ChevronDown,
  Flame,
  RefreshCw,
  Search,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  Wallet,
  X,
  Zap,
} from "lucide-react";
import { useWallet } from "../context/WalletContext";
import { useLanguage } from "../context/LanguageContext";

const HL_INFO_URL = "https://api.hyperliquid.xyz/info";
const MERIDIAN_BUILDER_ADDR = "0xDbd24cDeDc947B820b23ac47BD7B66A81C2Bf171" as `0x${string}`;
const BUILDER_FEE_TENTHS_BP = 50; // 0.05% (5 bps)
const FEATURED_COINS = ["BTC", "ETH", "SOL", "HYPE", "SUI", "DOGE", "ARB", "XRP"];
const INTERVALS = ["1m", "5m", "15m", "1h", "4h", "1d"] as const;
type CandleInterval = (typeof INTERVALS)[number];

const COIN_COLORS: Record<string, string> = {
  BTC: "from-amber-400 to-orange-500",
  ETH: "from-indigo-400 to-violet-600",
  SOL: "from-emerald-400 to-purple-500",
  HYPE: "from-teal-300 to-emerald-500",
  SUI: "from-sky-400 to-blue-600",
  DOGE: "from-yellow-400 to-amber-500",
  ARB: "from-blue-400 to-indigo-600",
  XRP: "from-slate-400 to-slate-600",
};

interface PerpMarket {
  index: number;
  name: string;
  szDecimals: number;
  maxLeverage: number;
  markPx: number;
  midPx: number;
  prevDayPx: number;
  change24hPct: number;
  dayNtlVlm: number;
  openInterest: number;
  funding: number;
}

interface BookLevel {
  px: number;
  sz: number;
  n: number;
  total: number;
}

interface RecentTrade {
  px: number;
  sz: number;
  side: "B" | "A";
  time: number;
}

interface OpenPosition {
  coin: string;
  szi: number;
  entryPx: number;
  positionValue: number;
  unrealizedPnl: number;
  returnOnEquity: number;
  liquidationPx: number | null;
  leverage: number;
  leverageType: string;
}

interface OpenOrder {
  oid: number;
  coin: string;
  side: string;
  limitPx: string;
  sz: string;
  timestamp: number;
}

interface UserFill {
  coin: string;
  px: string;
  sz: string;
  side: string;
  time: number;
  closedPnl: string;
  fee: string;
}

async function hlInfo<T = any>(payload: Record<string, unknown>): Promise<T> {
  const res = await fetch(HL_INFO_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`Hyperliquid API ${res.status}`);
  return res.json();
}

function fmtPrice(p: number): string {
  if (!Number.isFinite(p) || p <= 0) return "$0.00";
  if (p >= 1000) return `$${p.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`;
  if (p >= 1) return `$${p.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
  return `$${p.toFixed(6)}`;
}

function fmtCompactUsd(n: number): string {
  if (!Number.isFinite(n) || n === 0) return "$0";
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${sign}$${(abs / 1e3).toFixed(1)}K`;
  return `${sign}$${abs.toFixed(2)}`;
}

function formatSigPrice(px: number): string {
  if (!Number.isFinite(px) || px <= 0) return "0";
  if (px >= 10000) return px.toFixed(0);
  if (px >= 1000) return px.toFixed(1);
  if (px >= 10) return px.toFixed(2);
  if (px >= 1) return px.toFixed(4);
  return px.toPrecision(5);
}

function CoinBadge({ coin, size = "md" }: { coin: string; size?: "sm" | "md" }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [coin]);

  const grad = COIN_COLORS[coin] || "from-emerald-400 to-teal-600";
  const dim = size === "sm" ? "w-5 h-5 text-[9px]" : "w-8 h-8 text-xs";

  if (!failed) {
    return (
      <img
        src={`https://app.hyperliquid.xyz/coins/${encodeURIComponent(coin)}.svg`}
        alt={`${coin} logo`}
        onError={() => setFailed(true)}
        className={`${dim} rounded-full object-cover shrink-0 bg-white/10 ring-1 ring-white/15`}
        loading="lazy"
        decoding="async"
      />
    );
  }

  return (
    <span
      className={`${dim} rounded-full bg-gradient-to-br ${grad} text-white font-mono font-extrabold inline-flex items-center justify-center shrink-0 shadow-xs`}
    >
      {coin.slice(0, 2)}
    </span>
  );
}

export function PerpsPage() {
  const { address, isConnected, walletClient, setShowConnectModal } = useWallet();
  const { t } = useLanguage();

  const [markets, setMarkets] = useState<PerpMarket[]>([]);
  const [selectedCoin, setSelectedCoin] = useState<string>("BTC");
  const [marketPickerOpen, setMarketPickerOpen] = useState(false);
  const [marketSearch, setMarketSearch] = useState("");
  const [interval, setIntervalState] = useState<CandleInterval>("15m");
  const [ohlcStats, setOhlcStats] = useState<{ o: number; h: number; l: number; c: number } | null>(null);

  const [bids, setBids] = useState<BookLevel[]>([]);
  const [asks, setAsks] = useState<BookLevel[]>([]);
  const [recentTrades, setRecentTrades] = useState<RecentTrade[]>([]);
  const [bookTab, setBookTab] = useState<"book" | "trades">("book");

  // Order ticket state
  const [side, setSide] = useState<"long" | "short">("long");
  const [orderType, setOrderType] = useState<"market" | "limit">("market");
  const [limitPrice, setLimitPrice] = useState<string>("");
  const [sizeUsd, setSizeUsd] = useState<string>("100");
  const [leverage, setLeverage] = useState<number>(10);
  const [isCross, setIsCross] = useState<boolean>(true);
  const [reduceOnly, setReduceOnly] = useState<boolean>(false);

  // Account state
  const [accountEquity, setAccountEquity] = useState<number>(0);
  const [withdrawable, setWithdrawable] = useState<number>(0);
  const [positions, setPositions] = useState<OpenPosition[]>([]);
  const [openOrders, setOpenOrders] = useState<OpenOrder[]>([]);
  const [userFills, setUserFills] = useState<UserFill[]>([]);
  const [portfolioTab, setPortfolioTab] = useState<"positions" | "orders" | "fills">("positions");
  const [mobilePane, setMobilePane] = useState<"chart" | "book" | "trade">("chart");
  const [approvedBuilderFee, setApprovedBuilderFee] = useState<number>(0);
  const [builderReady, setBuilderReady] = useState<boolean>(false);

  // Action feedback
  const [submitting, setSubmitting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [loadingMarkets, setLoadingMarkets] = useState(true);

  // Chart refs
  const chartContainerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const volSeriesRef = useRef<ISeriesApi<"Histogram"> | null>(null);

  const selectedMarket = useMemo(
    () => markets.find((m) => m.name === selectedCoin) || markets[0] || null,
    [markets, selectedCoin]
  );

  useEffect(() => {
    if (selectedMarket && leverage > selectedMarket.maxLeverage) {
      setLeverage(selectedMarket.maxLeverage);
    }
  }, [selectedMarket, leverage]);

  // 1. Poll live markets (every 4s)
  const fetchMarkets = useCallback(async () => {
    try {
      const data = await hlInfo<[any, any[]]>({ type: "metaAndAssetCtxs" });
      const universe: any[] = data?.[0]?.universe || [];
      const ctxs: any[] = data?.[1] || [];
      const parsed: PerpMarket[] = universe
        .map((u, idx) => {
          const c = ctxs[idx] || {};
          const markPx = Number(c.markPx || 0);
          const prevDayPx = Number(c.prevDayPx || markPx);
          const change24hPct = prevDayPx > 0 ? ((markPx - prevDayPx) / prevDayPx) * 100 : 0;
          return {
            index: idx,
            name: String(u.name),
            szDecimals: Number(u.szDecimals ?? 4),
            maxLeverage: Number(u.maxLeverage ?? 20),
            markPx,
            midPx: Number(c.midPx || markPx),
            prevDayPx,
            change24hPct,
            dayNtlVlm: Number(c.dayNtlVlm || 0),
            openInterest: Number(c.openInterest || 0) * markPx,
            funding: Number(c.funding || 0),
          };
        })
        .filter((m) => m.markPx > 0);
      setMarkets(parsed);
    } catch {
      // ignore transient poll failures
    } finally {
      setLoadingMarkets(false);
    }
  }, []);

  useEffect(() => {
    fetchMarkets();
    const id = window.setInterval(fetchMarkets, 4000);
    return () => window.clearInterval(id);
  }, [fetchMarkets]);

  // 2. Poll L2 Orderbook & Recent Trades (every 2.5s)
  const fetchBookAndTrades = useCallback(async () => {
    try {
      const [bookRes, tradesRes] = await Promise.all([
        hlInfo<any>({ type: "l2Book", coin: selectedCoin }),
        hlInfo<any[]>({ type: "recentTrades", coin: selectedCoin }).catch(() => []),
      ]);
      const rawBids: any[] = bookRes?.levels?.[0] || [];
      const rawAsks: any[] = bookRes?.levels?.[1] || [];

      let bidCum = 0;
      const nextBids: BookLevel[] = rawBids.slice(0, 10).map((lvl) => {
        const px = Number(lvl.px);
        const sz = Number(lvl.sz);
        bidCum += sz;
        return { px, sz, n: Number(lvl.n || 1), total: bidCum };
      });

      let askCum = 0;
      const nextAsks: BookLevel[] = rawAsks.slice(0, 10).map((lvl) => {
        const px = Number(lvl.px);
        const sz = Number(lvl.sz);
        askCum += sz;
        return { px, sz, n: Number(lvl.n || 1), total: askCum };
      });

      setBids(nextBids);
      setAsks(nextAsks.reverse());

      if (Array.isArray(tradesRes)) {
        setRecentTrades(
          tradesRes.slice(0, 22).map((tr) => ({
            px: Number(tr.px),
            sz: Number(tr.sz),
            side: tr.side === "B" ? "B" : "A",
            time: Number(tr.time || Date.now()),
          }))
        );
      }
    } catch {
      // ignore transient errors
    }
  }, [selectedCoin]);

  useEffect(() => {
    fetchBookAndTrades();
    const id = window.setInterval(fetchBookAndTrades, 2500);
    return () => window.clearInterval(id);
  }, [fetchBookAndTrades]);

  // 3. Init & update Lightweight-Charts Pro Candlestick + Volume Histogram
  useEffect(() => {
    const el = chartContainerRef.current;
    if (!el) return;

    const chart = createChart(el, {
      layout: {
        background: { type: ColorType.Solid, color: "#0B0E14" },
        textColor: "#8B95A7",
        fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
        fontSize: 11,
      },
      grid: {
        vertLines: { color: "rgba(255,255,255,0.04)" },
        horzLines: { color: "rgba(255,255,255,0.04)" },
      },
      crosshair: {
        vertLine: { color: "rgba(52,211,153,0.35)", labelBackgroundColor: "#059669" },
        horzLine: { color: "rgba(52,211,153,0.35)", labelBackgroundColor: "#059669" },
      },
      rightPriceScale: {
        borderColor: "rgba(255,255,255,0.08)",
      },
      timeScale: {
        borderColor: "rgba(255,255,255,0.08)",
        timeVisible: true,
        secondsVisible: false,
      },
      width: el.clientWidth,
      height: 440,
    });

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: "#10B981",
      downColor: "#F43F5E",
      borderUpColor: "#10B981",
      borderDownColor: "#F43F5E",
      wickUpColor: "#10B981",
      wickDownColor: "#F43F5E",
    });

    const volumeSeries = chart.addSeries(HistogramSeries, {
      priceFormat: { type: "volume" },
      priceScaleId: "",
    });
    volumeSeries.priceScale().applyOptions({
      scaleMargins: { top: 0.82, bottom: 0 },
    });

    chartRef.current = chart;
    seriesRef.current = candleSeries;
    volSeriesRef.current = volumeSeries;

    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 0) {
        chart.applyOptions({ width: Math.floor(rect.width) });
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
      volSeriesRef.current = null;
    };
  }, []);

  const fetchCandles = useCallback(async () => {
    try {
      const intervalMsMap: Record<CandleInterval, number> = {
        "1m": 60_000,
        "5m": 5 * 60_000,
        "15m": 15 * 60_000,
        "1h": 60 * 60_000,
        "4h": 4 * 60 * 60_000,
        "1d": 24 * 60 * 60_000,
      };
      const endTime = Date.now();
      const startTime = endTime - intervalMsMap[interval] * 180;
      const rows = await hlInfo<any[]>({
        type: "candleSnapshot",
        req: { coin: selectedCoin, interval, startTime, endTime },
      });
      if (!Array.isArray(rows) || !seriesRef.current) return;
      const sorted = [...rows].sort((a, b) => Number(a.t) - Number(b.t));
      const formatted = sorted.map((c) => ({
        time: Math.floor(Number(c.t) / 1000) as UTCTimestamp,
        open: Number(c.o),
        high: Number(c.h),
        low: Number(c.l),
        close: Number(c.c),
      }));
      const volumes = sorted.map((c) => ({
        time: Math.floor(Number(c.t) / 1000) as UTCTimestamp,
        value: Number(c.v || 0),
        color: Number(c.c) >= Number(c.o) ? "rgba(16,185,129,0.28)" : "rgba(244,63,94,0.28)",
      }));
      seriesRef.current.setData(formatted);
      volSeriesRef.current?.setData(volumes);
      const last = formatted[formatted.length - 1];
      if (last) setOhlcStats({ o: last.open, h: last.high, l: last.low, c: last.close });
      chartRef.current?.timeScale().fitContent();
    } catch {
      // ignore transient errors
    }
  }, [selectedCoin, interval]);

  useEffect(() => {
    fetchCandles();
    const id = window.setInterval(fetchCandles, 12_000);
    return () => window.clearInterval(id);
  }, [fetchCandles]);

  // 4. Poll connected user's Hyperliquid account state
  const fetchAccount = useCallback(async () => {
    if (!address) {
      setAccountEquity(0);
      setWithdrawable(0);
      setPositions([]);
      setOpenOrders([]);
      setUserFills([]);
      setApprovedBuilderFee(0);
      return;
    }
    try {
      const [stateRes, spotStateRes, ordersRes, fillsRes, builderRes] = await Promise.all([
        hlInfo<any>({ type: "clearinghouseState", user: address }).catch(() => null),
        hlInfo<any>({ type: "spotClearinghouseState", user: address }).catch(() => null),
        hlInfo<any[]>({ type: "openOrders", user: address }).catch(() => []),
        hlInfo<any[]>({ type: "userFills", user: address }).catch(() => []),
        hlInfo<number>({
          type: "maxBuilderFee",
          user: address,
          builder: MERIDIAN_BUILDER_ADDR,
        }).catch(() => 0),
      ]);

      const perpEq = Number(stateRes?.marginSummary?.accountValue || 0);
      const perpWithdrawable = Number(stateRes?.withdrawable || 0);
      const spotUsdcRow = (spotStateRes?.balances || []).find((b: any) => b?.coin === "USDC");
      const spotUsdcTotal = Number(spotUsdcRow?.total || 0);
      const spotUsdcAvail = Math.max(0, spotUsdcTotal - Number(spotUsdcRow?.hold || 0));

      setAccountEquity(perpEq + spotUsdcTotal);
      setWithdrawable(perpWithdrawable + spotUsdcAvail);
      if (Array.isArray(stateRes?.assetPositions)) {
        const parsedPos: OpenPosition[] = stateRes.assetPositions
          .map((ap: any) => ap?.position)
          .filter((p: any) => p && Number(p.szi || 0) !== 0)
          .map((p: any) => ({
            coin: String(p.coin),
            szi: Number(p.szi),
            entryPx: Number(p.entryPx || 0),
            positionValue: Number(p.positionValue || 0),
            unrealizedPnl: Number(p.unrealizedPnl || 0),
            returnOnEquity: Number(p.returnOnEquity || 0) * 100,
            liquidationPx: p.liquidationPx ? Number(p.liquidationPx) : null,
            leverage: Number(p.leverage?.value || 1),
            leverageType: String(p.leverage?.type || "cross"),
          }));
        setPositions(parsedPos);
      }
      if (Array.isArray(ordersRes)) {
        setOpenOrders(
          ordersRes.map((o: any) => ({
            oid: Number(o.oid),
            coin: String(o.coin),
            side: String(o.side),
            limitPx: String(o.limitPx),
            sz: String(o.sz),
            timestamp: Number(o.timestamp || Date.now()),
          }))
        );
      }
      if (Array.isArray(fillsRes)) {
        setUserFills(
          fillsRes.slice(0, 20).map((f: any) => ({
            coin: String(f.coin),
            px: String(f.px),
            sz: String(f.sz),
            side: String(f.side),
            time: Number(f.time || Date.now()),
            closedPnl: String(f.closedPnl || "0"),
            fee: String(f.fee || "0"),
          }))
        );
      }
      setApprovedBuilderFee(Number(builderRes || 0));
    } catch {
      // ignore transient errors
    }
  }, [address]);

  useEffect(() => {
    let active = true;
    const checkBuilderBalance = async () => {
      try {
        const [perpRes, spotRes] = await Promise.all([
          hlInfo<any>({ type: "clearinghouseState", user: MERIDIAN_BUILDER_ADDR }).catch(() => null),
          hlInfo<any>({ type: "spotClearinghouseState", user: MERIDIAN_BUILDER_ADDR }).catch(() => null),
        ]);
        const perpVal = Number(perpRes?.marginSummary?.accountValue || 0);
        const spotUsdc = Number(
          (spotRes?.balances || []).find((b: any) => b?.coin === "USDC")?.total || 0
        );
        if (active) setBuilderReady(perpVal + spotUsdc >= 100);
      } catch {
        if (active) setBuilderReady(false);
      }
    };
    checkBuilderBalance();
    const id = window.setInterval(checkBuilderBalance, 60_000);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, []);

  useEffect(() => {
    fetchAccount();
    if (!address) return;
    const id = window.setInterval(fetchAccount, 6000);
    return () => window.clearInterval(id);
  }, [address, fetchAccount]);

  const getExchangeClient = useCallback(() => {
    if (!walletClient) throw new Error("Connect your wallet to sign Perps orders.");
    const transport = new hl.HttpTransport();
    return new hl.ExchangeClient({ transport, wallet: walletClient as any });
  }, [walletClient]);

  const handleApproveBuilder = async () => {
    if (!isConnected || !walletClient) {
      setShowConnectModal(true);
      return;
    }
    setSubmitting(true);
    setStatusMsg(null);
    try {
      const exch = getExchangeClient();
      await exch.approveBuilderFee({
        maxFeeRate: "0.05%",
        builder: MERIDIAN_BUILDER_ADDR,
      });
      setApprovedBuilderFee(BUILDER_FEE_TENTHS_BP);
      setStatusMsg({
        kind: "ok",
        text: t(
          "MERIDIAN Builder Fee (0.05%) approved! Ready for 1-click Perps execution.",
          "MERIDIAN 路由费 (0.05%) 授权成功，可立即下单。"
        ),
      });
      fetchAccount();
    } catch (e: any) {
      setStatusMsg({ kind: "err", text: e?.shortMessage || e?.message || "Approval cancelled" });
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateLeverage = async () => {
    if (!selectedMarket || !isConnected || !walletClient) {
      setShowConnectModal(true);
      return;
    }
    setSubmitting(true);
    setStatusMsg(null);
    try {
      const exch = getExchangeClient();
      await exch.updateLeverage({
        asset: selectedMarket.index,
        isCross,
        leverage,
      });
      setStatusMsg({
        kind: "ok",
        text: `${selectedMarket.name} ${isCross ? "Cross" : "Isolated"} ${leverage}× updated.`,
      });
    } catch (e: any) {
      setStatusMsg({ kind: "err", text: e?.shortMessage || e?.message || "Leverage update failed" });
    } finally {
      setSubmitting(false);
    }
  };

  const handlePlaceOrder = async () => {
    if (!selectedMarket) return;
    if (!isConnected || !walletClient) {
      setShowConnectModal(true);
      return;
    }
    const usdVal = Number(sizeUsd);
    if (!Number.isFinite(usdVal) || usdVal < 10) {
      setStatusMsg({
        kind: "err",
        text: t("Minimum Hyperliquid order size is $10.", "Hyperliquid 最小下单金额为 $10。"),
      });
      return;
    }
    const refPx =
      orderType === "limit" && Number(limitPrice) > 0
        ? Number(limitPrice)
        : selectedMarket.markPx;
    if (!refPx || refPx <= 0) return;

    const coinQty = Number((usdVal / refPx).toFixed(selectedMarket.szDecimals));
    if (coinQty <= 0) {
      setStatusMsg({ kind: "err", text: "Order size too small for asset precision." });
      return;
    }

    const execPx =
      orderType === "limit"
        ? formatSigPrice(refPx)
        : formatSigPrice(side === "long" ? refPx * 1.02 : refPx * 0.98);

    setSubmitting(true);
    setStatusMsg(null);
    try {
      const exch = getExchangeClient();
      const orderPayload: any = {
        orders: [
          {
            a: selectedMarket.index,
            b: side === "long",
            p: execPx,
            s: String(coinQty),
            r: reduceOnly,
            t: { limit: { tif: orderType === "market" ? "Ioc" : "Gtc" } },
          },
        ],
        grouping: "na",
      };
      if (builderReady && approvedBuilderFee >= BUILDER_FEE_TENTHS_BP) {
        orderPayload.builder = { b: MERIDIAN_BUILDER_ADDR, f: BUILDER_FEE_TENTHS_BP };
      }

      const res: any = await exch.order(orderPayload);
      const firstStatus = res?.response?.data?.statuses?.[0];
      if (firstStatus?.error) {
        throw new Error(firstStatus.error);
      }
      setStatusMsg({
        kind: "ok",
        text: `${side === "long" ? "Long" : "Short"} ${coinQty} ${selectedMarket.name} (${orderType.toUpperCase()}) submitted!`,
      });
      fetchAccount();
    } catch (e: any) {
      setStatusMsg({
        kind: "err",
        text: e?.shortMessage || e?.message || "Order failed (ensure USDC margin is deposited on Hyperliquid)",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleClosePosition = async (pos: OpenPosition) => {
    const mkt = markets.find((m) => m.name === pos.coin);
    if (!mkt || !walletClient) return;
    setSubmitting(true);
    setStatusMsg(null);
    try {
      const exch = getExchangeClient();
      const isLong = pos.szi > 0;
      const closePx = formatSigPrice(isLong ? mkt.markPx * 0.98 : mkt.markPx * 1.02);
      await exch.order({
        orders: [
          {
            a: mkt.index,
            b: !isLong,
            p: closePx,
            s: Math.abs(pos.szi).toFixed(mkt.szDecimals),
            r: true,
            t: { limit: { tif: "Ioc" } },
          },
        ],
        grouping: "na",
      });
      setStatusMsg({ kind: "ok", text: `Closed ${pos.coin} position at market.` });
      fetchAccount();
    } catch (e: any) {
      setStatusMsg({ kind: "err", text: e?.shortMessage || e?.message || "Close failed" });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelOrder = async (ord: OpenOrder) => {
    const mkt = markets.find((m) => m.name === ord.coin);
    if (!mkt || !walletClient) return;
    setSubmitting(true);
    setStatusMsg(null);
    try {
      const exch = getExchangeClient();
      await exch.cancel({ cancels: [{ a: mkt.index, o: ord.oid }] });
      setStatusMsg({ kind: "ok", text: `Cancelled ${ord.coin} order #${ord.oid}.` });
      fetchAccount();
    } catch (e: any) {
      setStatusMsg({ kind: "err", text: e?.shortMessage || e?.message || "Cancel failed" });
    } finally {
      setSubmitting(false);
    }
  };

  const filteredMarkets = useMemo(() => {
    const q = marketSearch.trim().toLowerCase();
    const list = q
      ? markets.filter((m) => m.name.toLowerCase().includes(q))
      : [...markets].sort((a, b) => b.dayNtlVlm - a.dayNtlVlm);
    return list.slice(0, 60);
  }, [markets, marketSearch]);

  const numericSizeUsd = Number(sizeUsd) || 0;
  const estMargin = leverage > 0 ? numericSizeUsd / leverage : 0;
  const estEntryPx =
    orderType === "limit" && Number(limitPrice) > 0
      ? Number(limitPrice)
      : selectedMarket?.markPx || 0;
  const estQty = estEntryPx > 0 ? numericSizeUsd / estEntryPx : 0;
  const estLiqPx =
    estEntryPx > 0 && leverage > 1
      ? side === "long"
        ? estEntryPx * (1 - 0.9 / leverage)
        : estEntryPx * (1 + 0.9 / leverage)
      : 0;

  const { maxBookTotal, bidPressurePct, spreadUsd, spreadBps } = useMemo(() => {
    const bidTot = bids.length ? bids[bids.length - 1].total : 0;
    const askTot = asks.length ? asks[0].total : 0;
    const bestBid = bids[0]?.px || 0;
    const bestAsk = asks[asks.length - 1]?.px || 0;
    const sp = bestAsk > 0 && bestBid > 0 ? Math.max(0, bestAsk - bestBid) : 0;
    const bps = bestBid > 0 ? (sp / bestBid) * 10000 : 0;
    return {
      maxBookTotal: Math.max(bidTot, askTot, 0.0001),
      bidPressurePct: bidTot + askTot > 0 ? (bidTot / (bidTot + askTot)) * 100 : 50,
      spreadUsd: sp,
      spreadBps: bps,
    };
  }, [bids, asks]);

  const maxLev = selectedMarket?.maxLeverage || 40;
  const levPresets = useMemo(() => {
    const base = [2, 5, 10, 20, maxLev].filter((v) => v <= maxLev);
    return Array.from(new Set(base));
  }, [maxLev]);

  return (
    <div className="max-w-[1400px] mx-auto px-3 sm:px-5 pt-4 pb-24 sm:py-6 space-y-3.5">
      {/* Top Quick-Pick Ticker Strip (Single clean row, horizontally scrollable on mobile) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center justify-between sm:justify-start gap-2.5 shrink-0">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#0B0D12] text-white text-[11px] font-mono font-semibold shadow-xs">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            MERIDIAN PERPS
          </span>
          <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[#6B7280]">
            <Activity className="w-3 h-3 text-emerald-600" />
            {markets.length || 235} {t("markets", "市场")} · {builderReady ? "0.05%" : "0% Fee"}
          </span>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
          {FEATURED_COINS.map((coin) => {
            const m = markets.find((x) => x.name === coin);
            const active = selectedCoin === coin;
            return (
              <button
                key={coin}
                type="button"
                onClick={() => {
                  setSelectedCoin(coin);
                  setLimitPrice("");
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono font-semibold border transition whitespace-nowrap shrink-0 ${
                  active
                    ? "bg-[#0B0D12] text-white border-[#0B0D12] shadow-xs"
                    : "bg-white text-[#525866] border-[#E2E4EA] hover:border-[#0B0D12]/30 hover:text-[#0B0D12]"
                }`}
              >
                <CoinBadge coin={coin} size="sm" />
                <span>{coin}</span>
                {m ? (
                  <span
                    className={
                      m.change24hPct >= 0
                        ? active
                          ? "text-emerald-400"
                          : "text-emerald-600"
                        : active
                        ? "text-rose-400"
                        : "text-rose-600"
                    }
                  >
                    {m.change24hPct >= 0 ? "+" : ""}
                    {m.change24hPct.toFixed(1)}%
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      {/* Unified Obsidian Pro Trading Cockpit */}
      <div className="rounded-2xl sm:rounded-3xl bg-[#0B0E14] text-white border border-[#1E2430] shadow-2xl overflow-hidden">
        {/* Cockpit Header Bar */}
        <div className="px-3.5 sm:px-5 py-3.5 border-b border-white/10 bg-gradient-to-r from-[#0E131C] via-[#0B0E14] to-[#0E1418] flex flex-col xl:flex-row xl:items-center justify-between gap-3.5 relative">
          <div className="flex items-center justify-between sm:justify-start gap-3.5">
            <div className="relative">
              <button
                type="button"
                onClick={() => setMarketPickerOpen((v) => !v)}
                className="inline-flex items-center gap-2.5 px-3 py-2 rounded-2xl bg-white/[0.05] hover:bg-white/[0.09] border border-white/10 transition"
              >
                <CoinBadge coin={selectedCoin} size="md" />
                <div className="text-left">
                  <div className="flex items-center gap-1.5">
                    <span className="font-serif text-lg sm:text-xl font-semibold tracking-tight text-white">
                      {selectedCoin}-USD
                    </span>
                    <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 text-[10px] font-mono font-bold border border-emerald-500/30">
                      {maxLev}×
                    </span>
                  </div>
                  <div className="text-[10px] font-mono text-slate-400">
                    {t("Perpetual · USDC Margin", "永续合约 · USDC 保证金")}
                  </div>
                </div>
                <ChevronDown className="w-4 h-4 text-slate-400 ml-1" />
              </button>

              {marketPickerOpen && (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setMarketPickerOpen(false)}
                  />
                  <div className="absolute left-0 mt-2 w-72 sm:w-80 rounded-2xl bg-[#111622] border border-white/15 shadow-2xl z-40 p-2.5 space-y-2 text-white">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={marketSearch}
                        onChange={(e) => setMarketSearch(e.target.value)}
                        placeholder={t("Search 235+ perps...", "搜索 235+ 永续合约...")}
                        className="w-full pl-8 pr-3 py-2 rounded-xl bg-white/[0.05] border border-white/10 text-xs text-white placeholder:text-slate-500 outline-none focus:border-emerald-400"
                      />
                    </div>
                    <div className="max-h-72 overflow-y-auto divide-y divide-white/[0.06]">
                      {filteredMarkets.map((m) => (
                        <button
                          key={m.name}
                          type="button"
                          onClick={() => {
                            setSelectedCoin(m.name);
                            setLimitPrice("");
                            setMarketPickerOpen(false);
                          }}
                          className="w-full px-2.5 py-2 flex items-center justify-between text-left hover:bg-white/[0.06] rounded-lg transition"
                        >
                          <div className="flex items-center gap-2">
                            <CoinBadge coin={m.name} size="sm" />
                            <div>
                              <div className="text-xs font-bold text-white">
                                {m.name}-USD{" "}
                                <span className="text-[10px] font-mono text-emerald-400 font-semibold">
                                  {m.maxLeverage}×
                                </span>
                              </div>
                              <div className="text-[10px] font-mono text-slate-400">
                                Vol {fmtCompactUsd(m.dayNtlVlm)}
                              </div>
                            </div>
                          </div>
                          <div className="text-right font-mono">
                            <div className="text-xs font-semibold text-white">
                              {fmtPrice(m.markPx)}
                            </div>
                            <div
                              className={`text-[10px] font-semibold ${
                                m.change24hPct >= 0 ? "text-emerald-400" : "text-rose-400"
                              }`}
                            >
                              {m.change24hPct >= 0 ? "+" : ""}
                              {m.change24hPct.toFixed(2)}%
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>

            <div>
              <div className="text-xl sm:text-2xl font-mono font-bold tracking-tight text-white">
                {selectedMarket ? fmtPrice(selectedMarket.markPx) : "—"}
              </div>
              <div
                className={`text-[11px] font-mono font-semibold ${
                  (selectedMarket?.change24hPct ?? 0) >= 0 ? "text-emerald-400" : "text-rose-400"
                }`}
              >
                {(selectedMarket?.change24hPct ?? 0) >= 0 ? "+" : ""}
                {(selectedMarket?.change24hPct ?? 0).toFixed(2)}% (24h)
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-5 text-xs">
            <div className="rounded-xl bg-white/[0.03] border border-white/[0.06] px-3 py-2 sm:bg-transparent sm:border-0 sm:p-0">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">
                {t("24h Volume", "24h 成交量")}
              </div>
              <div className="font-mono font-semibold text-white mt-0.5 tabular-nums">
                {selectedMarket ? fmtCompactUsd(selectedMarket.dayNtlVlm) : "—"}
              </div>
            </div>
            <div className="rounded-xl bg-white/[0.03] border border-white/[0.06] px-3 py-2 sm:bg-transparent sm:border-0 sm:p-0">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">
                {t("Open Interest", "未平仓合约")}
              </div>
              <div className="font-mono font-semibold text-white mt-0.5 tabular-nums">
                {selectedMarket ? fmtCompactUsd(selectedMarket.openInterest) : "—"}
              </div>
            </div>
            <div className="rounded-xl bg-white/[0.03] border border-white/[0.06] px-3 py-2 sm:bg-transparent sm:border-0 sm:p-0">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">
                {t("1h Funding", "1h 资金费率")}
              </div>
              <div
                className={`font-mono font-semibold mt-0.5 tabular-nums ${
                  (selectedMarket?.funding ?? 0) >= 0 ? "text-emerald-400" : "text-rose-400"
                }`}
              >
                {selectedMarket ? `${(selectedMarket.funding * 100).toFixed(4)}%` : "—"}
              </div>
            </div>
            <div className="rounded-xl bg-white/[0.03] border border-white/[0.06] px-3 py-2 sm:bg-transparent sm:border-0 sm:p-0">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">
                {t("Account Equity", "账户净值")}
              </div>
              <div className="font-mono font-semibold text-emerald-300 mt-0.5 tabular-nums">
                {isConnected ? `$${accountEquity.toFixed(2)}` : t("Not connected", "未连接")}
              </div>
            </div>
          </div>
        </div>

        {/* Mobile-Only Section Switcher (Chart / Order Book / Trade) */}
        <div className="lg:hidden grid grid-cols-3 gap-1 p-2 bg-[#0D1118] border-b border-white/10">
          {(
            [
              ["chart", t("Chart", "图表")],
              ["book", t("Order Book", "盘口")],
              ["trade", t("Trade", "下单")],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setMobilePane(id)}
              className={`py-2 rounded-xl text-xs font-mono font-semibold transition ${
                mobilePane === id
                  ? "bg-emerald-500 text-[#0B0E14] shadow-xs"
                  : "text-slate-400 hover:text-white bg-white/[0.03]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Seamless 3-Column Bento Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-white/10">
          {/* Column 1: Pro Chart (6 cols) */}
          <div className={`${mobilePane === "chart" ? "flex" : "hidden lg:flex"} lg:col-span-6 p-3.5 sm:p-4 flex-col gap-3 bg-[#0B0E14]`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1 bg-white/[0.04] p-0.5 rounded-xl border border-white/[0.06]">
                {INTERVALS.map((iv) => (
                  <button
                    key={iv}
                    type="button"
                    onClick={() => setIntervalState(iv)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-semibold transition ${
                      interval === iv
                        ? "bg-emerald-500 text-[#0B0E14]"
                        : "text-slate-400 hover:text-white"
                    }`}
                  >
                    {iv}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-3 text-[10px] font-mono text-slate-400">
                {ohlcStats && (
                  <div className="hidden sm:flex items-center gap-2">
                    <span>O <b className="text-slate-200">{ohlcStats.o.toLocaleString()}</b></span>
                    <span>H <b className="text-emerald-400">{ohlcStats.h.toLocaleString()}</b></span>
                    <span>L <b className="text-rose-400">{ohlcStats.l.toLocaleString()}</b></span>
                    <span>C <b className="text-white">{ohlcStats.c.toLocaleString()}</b></span>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => {
                    fetchMarkets();
                    fetchCandles();
                    fetchBookAndTrades();
                  }}
                  className="inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300"
                >
                  <RefreshCw className={`w-3 h-3 ${loadingMarkets ? "animate-spin" : ""}`} />
                  LIVE
                </button>
              </div>
            </div>

            <div ref={chartContainerRef} className="w-full h-[340px] lg:h-[460px] rounded-xl overflow-hidden" />
          </div>

          {/* Column 2: Pro Order Book & Trades (3 cols) */}
          <div className={`${mobilePane === "book" ? "flex" : "hidden lg:flex"} lg:col-span-3 p-3.5 sm:p-4 flex-col justify-between bg-[#0D1118]`}>
            <div>
              <div className="flex items-center justify-between gap-2 pb-2.5 mb-2 border-b border-white/10">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setBookTab("book")}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                      bookTab === "book"
                        ? "bg-white/12 text-white"
                        : "text-slate-400 hover:text-white"
                    }`}
                  >
                    {t("Order Book", "订单簿")}
                  </button>
                  <button
                    type="button"
                    onClick={() => setBookTab("trades")}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                      bookTab === "trades"
                        ? "bg-white/12 text-white"
                        : "text-slate-400 hover:text-white"
                    }`}
                  >
                    {t("Trades", "最新成交")}
                  </button>
                </div>
                {bookTab === "book" && (
                  <span className="text-[10px] font-mono text-slate-400">
                    {spreadBps.toFixed(1)} bps
                  </span>
                )}
              </div>

              {bookTab === "book" ? (
                <div className="text-[11px] font-mono space-y-1">
                  <div className="grid grid-cols-3 text-[10px] text-slate-500 pb-1">
                    <span>{t("Price", "价格")}</span>
                    <span className="text-right">{t("Size", "数量")}</span>
                    <span className="text-right">{t("Total", "累计")}</span>
                  </div>

                  {/* Asks */}
                  <div className="space-y-[2px]">
                    {asks.slice(-9).map((lvl, i) => (
                      <button
                        key={`a-${i}`}
                        type="button"
                        onClick={() => {
                          setOrderType("limit");
                          setLimitPrice(String(lvl.px));
                        }}
                        className="relative w-full grid grid-cols-3 py-[3px] px-1.5 rounded hover:bg-rose-500/15 transition text-left overflow-hidden"
                      >
                        <div
                          aria-hidden
                          className="absolute right-0 top-0 bottom-0 bg-rose-500/15"
                          style={{ width: `${Math.min(100, (lvl.total / maxBookTotal) * 100)}%` }}
                        />
                        <span className="relative text-rose-400 font-semibold">{lvl.px.toLocaleString()}</span>
                        <span className="relative text-right text-slate-200">{lvl.sz.toFixed(3)}</span>
                        <span className="relative text-right text-slate-500">{lvl.total.toFixed(2)}</span>
                      </button>
                    ))}
                  </div>

                  {/* Live Spread Banner */}
                  <div className="my-2 py-2 px-2.5 rounded-xl bg-white/[0.04] border border-white/10 flex items-center justify-between">
                    <span className="font-bold text-sm text-white">
                      {selectedMarket ? fmtPrice(selectedMarket.markPx) : "—"}
                    </span>
                    <span className="text-[10px] text-slate-400">
                      Spread ${spreadUsd.toFixed(1)}
                    </span>
                  </div>

                  {/* Bids */}
                  <div className="space-y-[2px]">
                    {bids.slice(0, 9).map((lvl, i) => (
                      <button
                        key={`b-${i}`}
                        type="button"
                        onClick={() => {
                          setOrderType("limit");
                          setLimitPrice(String(lvl.px));
                        }}
                        className="relative w-full grid grid-cols-3 py-[3px] px-1.5 rounded hover:bg-emerald-500/15 transition text-left overflow-hidden"
                      >
                        <div
                          aria-hidden
                          className="absolute right-0 top-0 bottom-0 bg-emerald-500/15"
                          style={{ width: `${Math.min(100, (lvl.total / maxBookTotal) * 100)}%` }}
                        />
                        <span className="relative text-emerald-400 font-semibold">{lvl.px.toLocaleString()}</span>
                        <span className="relative text-right text-slate-200">{lvl.sz.toFixed(3)}</span>
                        <span className="relative text-right text-slate-500">{lvl.total.toFixed(2)}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="overflow-y-auto max-h-[405px] text-[11px] font-mono space-y-1">
                  <div className="grid grid-cols-3 text-[10px] text-slate-500 pb-1">
                    <span>{t("Price", "价格")}</span>
                    <span className="text-right">{t("Size", "数量")}</span>
                    <span className="text-right">{t("Time", "时间")}</span>
                  </div>
                  {recentTrades.map((tr, idx) => (
                    <div key={idx} className="grid grid-cols-3 py-0.5">
                      <span className={tr.side === "B" ? "text-emerald-400 font-semibold" : "text-rose-400 font-semibold"}>
                        {tr.px.toLocaleString()}
                      </span>
                      <span className="text-right text-slate-200">{tr.sz.toFixed(4)}</span>
                      <span className="text-right text-slate-500">
                        {new Date(tr.time).toLocaleTimeString([], { hour12: false })}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Buy / Sell Book Pressure Bar */}
            {bookTab === "book" && (
              <div className="pt-3 mt-2 border-t border-white/10 space-y-1">
                <div className="flex justify-between text-[10px] font-mono">
                  <span className="text-emerald-400 font-semibold">B {bidPressurePct.toFixed(0)}%</span>
                  <span className="text-rose-400 font-semibold">{(100 - bidPressurePct).toFixed(0)}% S</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-rose-500/40 overflow-hidden flex">
                  <div
                    className="h-full bg-emerald-400 transition-all duration-500"
                    style={{ width: `${bidPressurePct}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Column 3: Pro Non-Custodial Order Ticket (3 cols) */}
          <div className={`${mobilePane === "trade" ? "flex" : "hidden lg:flex"} lg:col-span-3 p-4 flex-col justify-between gap-4 bg-[#0F131C]`}>
            <div className="space-y-3.5">
              {/* Long / Short Toggle */}
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-white/[0.04] border border-white/10">
                <button
                  type="button"
                  onClick={() => setSide("long")}
                  className={`py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                    side === "long"
                      ? "bg-emerald-500 text-[#0B0E14] shadow-md shadow-emerald-500/20"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  <TrendingUp className="w-3.5 h-3.5" />
                  {t("Long", "做多")}
                </button>
                <button
                  type="button"
                  onClick={() => setSide("short")}
                  className={`py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                    side === "short"
                      ? "bg-rose-500 text-white shadow-md shadow-rose-500/20"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  <TrendingDown className="w-3.5 h-3.5" />
                  {t("Short", "做空")}
                </button>
              </div>

              {/* Order Type + Cross/Isolated */}
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-1 bg-white/[0.04] p-0.5 rounded-xl border border-white/[0.06]">
                  {(["market", "limit"] as const).map((ot) => (
                    <button
                      key={ot}
                      type="button"
                      onClick={() => setOrderType(ot)}
                      className={`px-3 py-1 rounded-lg text-[11px] font-semibold transition ${
                        orderType === ot
                          ? "bg-white/15 text-white"
                          : "text-slate-400 hover:text-white"
                      }`}
                    >
                      {ot === "market" ? t("Market", "市价") : t("Limit", "限价")}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setIsCross((v) => !v)}
                  className="px-2.5 py-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-[11px] font-mono font-semibold text-slate-200 transition"
                >
                  {isCross ? "Cross" : "Isolated"}
                </button>
              </div>

              {/* Limit Price */}
              {orderType === "limit" && (
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-slate-400">
                    {t("Limit Price (USD)", "限价 (USD)")}
                  </label>
                  <input
                    type="number"
                    value={limitPrice}
                    onChange={(e) => setLimitPrice(e.target.value)}
                    placeholder={selectedMarket ? String(selectedMarket.markPx) : "0.00"}
                    className="w-full px-3 py-2.5 rounded-xl bg-white/[0.05] border border-white/10 text-xs font-mono font-semibold text-white outline-none focus:border-emerald-400"
                  />
                </div>
              )}

              {/* Order Size USD */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-slate-400">
                    {t("Order Size (USD)", "仓位价值 (USD)")}
                  </span>
                  <span className="font-mono text-slate-300">
                    ≈ {estQty.toFixed(Math.min(4, selectedMarket?.szDecimals ?? 4))} {selectedCoin}
                  </span>
                </div>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-mono text-sm">
                    $
                  </span>
                  <input
                    type="number"
                    value={sizeUsd}
                    onChange={(e) => setSizeUsd(e.target.value)}
                    min="10"
                    className="w-full pl-7 pr-3 py-2.5 rounded-xl bg-white/[0.05] border border-white/10 text-sm font-mono font-bold text-white outline-none focus:border-emerald-400"
                  />
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {[25, 50, 75, 100].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => {
                        const base = accountEquity > 0 ? accountEquity * leverage : 1000;
                        setSizeUsd(Math.max(10, Math.floor((base * pct) / 100)).toString());
                      }}
                      className="py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] border border-white/10 text-[10px] font-mono font-semibold text-slate-300 transition"
                    >
                      {pct}%
                    </button>
                  ))}
                </div>
              </div>

              {/* Leverage + Quick Presets */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-slate-400">{t("Leverage", "杠杆倍数")}</span>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 font-mono font-bold">
                      {leverage}×
                    </span>
                    {isConnected && (
                      <button
                        type="button"
                        onClick={handleUpdateLeverage}
                        disabled={submitting}
                        className="text-[10px] font-semibold text-emerald-400 hover:underline"
                      >
                        {t("Set", "应用")}
                      </button>
                    )}
                  </div>
                </div>
                <input
                  type="range"
                  min={1}
                  max={maxLev}
                  value={leverage}
                  onChange={(e) => setLeverage(Number(e.target.value))}
                  className="w-full accent-emerald-400"
                />
                <div className="flex items-center gap-1">
                  {levPresets.map((lv) => (
                    <button
                      key={lv}
                      type="button"
                      onClick={() => setLeverage(lv)}
                      className={`flex-1 py-1 rounded-lg text-[10px] font-mono font-semibold border transition ${
                        leverage === lv
                          ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-300"
                          : "bg-white/[0.03] border-white/10 text-slate-400 hover:text-white"
                      }`}
                    >
                      {lv}×
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex items-center gap-2 text-[11px] text-slate-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={reduceOnly}
                  onChange={(e) => setReduceOnly(e.target.checked)}
                  className="rounded border-white/20 bg-white/5 accent-emerald-400"
                />
                {t("Reduce-Only", "只减仓")}
              </label>

              {/* Telemetry Summary */}
              <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-3 space-y-1.5 text-[11px] font-mono">
                <div className="flex justify-between">
                  <span className="text-slate-400">{t("Margin Required", "所需保证金")}</span>
                  <span className="font-semibold text-white">${estMargin.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">{t("Est. Liq Price", "预估强平价")}</span>
                  <span className="font-semibold text-amber-400">
                    {estLiqPx > 0 ? fmtPrice(estLiqPx) : "—"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">{t("MERIDIAN Fee", "MERIDIAN 费用")}</span>
                  <span className="font-semibold text-emerald-400">
                    {builderReady ? "0.05%" : "0% (Promo)"}
                  </span>
                </div>
              </div>
            </div>

            {/* Submit & Funding */}
            <div className="space-y-2.5">
              {builderReady && isConnected && approvedBuilderFee < BUILDER_FEE_TENTHS_BP && (
                <button
                  type="button"
                  onClick={handleApproveBuilder}
                  disabled={submitting}
                  className="w-full py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/30 text-emerald-300 text-[11px] font-semibold flex items-center justify-center gap-1.5 transition"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {t("Approve MERIDIAN Builder (0.05%)", "授权 MERIDIAN Builder (0.05%)")}
                </button>
              )}

              <button
                type="button"
                onClick={isConnected ? handlePlaceOrder : () => setShowConnectModal(true)}
                disabled={submitting}
                className={`w-full py-3 rounded-2xl text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-lg ${
                  !isConnected
                    ? "bg-white text-[#0B0E14] hover:bg-slate-100"
                    : side === "long"
                    ? "bg-emerald-500 hover:bg-emerald-400 text-[#0B0E14] shadow-emerald-500/20"
                    : "bg-rose-500 hover:bg-rose-400 text-white shadow-rose-500/20"
                }`}
              >
                {!isConnected ? (
                  <>
                    <Wallet className="w-3.5 h-3.5" />
                    {t("Connect Wallet to Trade", "连接钱包开始交易")}
                  </>
                ) : submitting ? (
                  t("Signing EIP-712...", "正在签名...")
                ) : (
                  <>
                    <Zap className="w-3.5 h-3.5" />
                    {side === "long" ? t("Long", "做多") : t("Short", "做空")} {selectedCoin} · {leverage}×
                  </>
                )}
              </button>

              {statusMsg && (
                <div
                  className={`p-2.5 rounded-xl text-[11px] border flex items-start justify-between gap-2 ${
                    statusMsg.kind === "ok"
                      ? "bg-emerald-500/15 border-emerald-400/30 text-emerald-200"
                      : "bg-rose-500/15 border-rose-400/30 text-rose-200"
                  }`}
                >
                  <span className="break-words">{statusMsg.text}</span>
                  <button type="button" onClick={() => setStatusMsg(null)}>
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <div className="pt-1 flex items-center justify-between text-[11px] text-slate-400">
                <Link to="/bridge" className="hover:text-white font-semibold inline-flex items-center gap-1">
                  {t("Bridge USDC", "跨链 USDC")}
                  <ArrowUpRight className="w-3 h-3" />
                </Link>
                <a
                  href="https://app.hyperliquid.xyz/trade"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-emerald-400 font-semibold inline-flex items-center gap-1"
                >
                  {t("Deposit Margin", "充值保证金")}
                  <ArrowUpRight className="w-3 h-3" />
                </a>
              </div>
            </div>
          </div>
        </div>

        {/* Integrated Bottom Portfolio Dock */}
        <div className="border-t border-white/10 bg-[#0B0E14] px-4 sm:px-5 py-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:pb-0">
              {(
                [
                  ["positions", `${t("Positions", "当前持仓")} (${positions.length})`],
                  ["orders", `${t("Open Orders", "当前挂单")} (${openOrders.length})`],
                  ["fills", `${t("Trade History", "成交记录")} (${userFills.length})`],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setPortfolioTab(key)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                    portfolioTab === key
                      ? "bg-white/12 text-white"
                      : "text-slate-400 hover:text-white hover:bg-white/[0.04]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-4 text-[11px] font-mono text-slate-400">
              <span>
                {t("Withdrawable", "可提取")}: <b className="text-white">${withdrawable.toFixed(2)}</b>
              </span>
              <Link
                to="/flywheel"
                className="hidden sm:inline-flex items-center gap-1 text-emerald-400 hover:underline"
              >
                <Flame className="w-3 h-3" />
                {t("Flywheel", "飞轮机制")}
              </Link>
            </div>
          </div>

          {!isConnected ? (
            <div className="py-6 text-center text-xs text-slate-400">
              {t(
                "Connect your wallet to view live Hyperliquid positions, open orders, and real-time PnL.",
                "连接钱包即可查看实时 Hyperliquid 持仓、挂单与盈亏。"
              )}
            </div>
          ) : portfolioTab === "positions" ? (
            positions.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400">
                {t("No open Perps positions yet.", "暂无持仓。")}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs font-mono">
                  <thead>
                    <tr className="text-left text-[10px] uppercase text-slate-500 border-b border-white/10">
                      <th className="py-2 pr-3">Market</th>
                      <th className="py-2 pr-3">Size</th>
                      <th className="py-2 pr-3">Entry</th>
                      <th className="py-2 pr-3">Liq. Price</th>
                      <th className="py-2 pr-3">uPnL (ROE)</th>
                      <th className="py-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {positions.map((p) => (
                      <tr key={p.coin}>
                        <td className="py-2.5 pr-3 font-bold text-white">
                          {p.coin}-USD{" "}
                          <span
                            className={`ml-1 px-1.5 py-0.5 rounded text-[10px] ${
                              p.szi > 0
                                ? "bg-emerald-500/20 text-emerald-300"
                                : "bg-rose-500/20 text-rose-300"
                            }`}
                          >
                            {p.szi > 0 ? "LONG" : "SHORT"} {p.leverage}×
                          </span>
                        </td>
                        <td className="py-2.5 pr-3 text-slate-200">
                          {Math.abs(p.szi)} ({fmtCompactUsd(p.positionValue)})
                        </td>
                        <td className="py-2.5 pr-3 text-slate-200">{fmtPrice(p.entryPx)}</td>
                        <td className="py-2.5 pr-3 text-amber-400">
                          {p.liquidationPx ? fmtPrice(p.liquidationPx) : "—"}
                        </td>
                        <td
                          className={`py-2.5 pr-3 font-bold ${
                            p.unrealizedPnl >= 0 ? "text-emerald-400" : "text-rose-400"
                          }`}
                        >
                          {p.unrealizedPnl >= 0 ? "+" : ""}
                          ${p.unrealizedPnl.toFixed(2)} ({p.returnOnEquity >= 0 ? "+" : ""}
                          {p.returnOnEquity.toFixed(1)}%)
                        </td>
                        <td className="py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => handleClosePosition(p)}
                            disabled={submitting}
                            className="px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 text-[11px] font-semibold"
                          >
                            {t("Close", "市价平仓")}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : portfolioTab === "orders" ? (
            openOrders.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400">
                {t("No open limit orders.", "暂无挂单。")}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs font-mono">
                  <thead>
                    <tr className="text-left text-[10px] uppercase text-slate-500 border-b border-white/10">
                      <th className="py-2 pr-3">Market</th>
                      <th className="py-2 pr-3">Side</th>
                      <th className="py-2 pr-3">Limit Price</th>
                      <th className="py-2 pr-3">Size</th>
                      <th className="py-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {openOrders.map((o) => (
                      <tr key={o.oid}>
                        <td className="py-2.5 pr-3 font-bold text-white">{o.coin}-USD</td>
                        <td className={`py-2.5 pr-3 font-bold ${o.side === "B" ? "text-emerald-400" : "text-rose-400"}`}>
                          {o.side === "B" ? "BUY" : "SELL"}
                        </td>
                        <td className="py-2.5 pr-3 text-slate-200">${Number(o.limitPx).toLocaleString()}</td>
                        <td className="py-2.5 pr-3 text-slate-200">{o.sz}</td>
                        <td className="py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => handleCancelOrder(o)}
                            disabled={submitting}
                            className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[11px] font-semibold"
                          >
                            {t("Cancel", "撤单")}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : userFills.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-400">
              {t("No recent trade fills.", "暂无历史成交记录。")}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs font-mono">
                <thead>
                  <tr className="text-left text-[10px] uppercase text-slate-500 border-b border-white/10">
                    <th className="py-2 pr-3">Market</th>
                    <th className="py-2 pr-3">Side</th>
                    <th className="py-2 pr-3">Price</th>
                    <th className="py-2 pr-3">Size</th>
                    <th className="py-2 pr-3">Closed PnL</th>
                    <th className="py-2 text-right">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {userFills.map((f, idx) => (
                    <tr key={idx}>
                      <td className="py-2 pr-3 font-bold text-white">{f.coin}-USD</td>
                      <td className={`py-2 pr-3 font-bold ${f.side === "B" ? "text-emerald-400" : "text-rose-400"}`}>
                        {f.side === "B" ? "BUY" : "SELL"}
                      </td>
                      <td className="py-2 pr-3 text-slate-200">${Number(f.px).toLocaleString()}</td>
                      <td className="py-2 pr-3 text-slate-200">{f.sz}</td>
                      <td className={`py-2 pr-3 ${Number(f.closedPnl) >= 0 ? "text-emerald-400" : "text-rose-400"}`}>
                        ${Number(f.closedPnl).toFixed(2)}
                      </td>
                      <td className="py-2 text-right text-slate-500">
                        {new Date(f.time).toLocaleTimeString([], { hour12: false })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
