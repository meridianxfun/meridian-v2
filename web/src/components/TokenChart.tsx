import { useEffect, useMemo, useRef, useState } from "react";
import {
  createChart,
  CandlestickSeries,
  AreaSeries,
  HistogramSeries,
  ColorType,
  CrosshairMode,
  LineStyle,
  type UTCTimestamp,
  type IChartApi,
} from "lightweight-charts";
import {
  BarChart3,
  TrendingUp,
  Maximize2,
  Minimize2,
  ExternalLink,
  RotateCcw,
} from "lucide-react";
import { StockBadge, formatUsd } from "./Brand";

export interface ChartSwapLog {
  txHash: string;
  trader: string;
  isBuy: boolean;
  anchorAmount: number;
  tokenAmount: number;
  spotPriceAnchor: number;
  timestamp: number;
}

type CandleInterval = "1m" | "5m" | "15m" | "1h" | "4h" | "1d";
type ChartStyle = "candles" | "area";
type ChartEngine = "native" | "dexscreener";

const INTERVAL_SECONDS: Record<CandleInterval, number> = {
  "1m": 60,
  "5m": 300,
  "15m": 900,
  "1h": 3600,
  "4h": 14400,
  "1d": 86400,
};

interface TokenChartProps {
  symbol: string;
  anchorSymbol: string;
  pairTicker: string;
  anchorPriceUsd: number;
  totalSupply: number;
  currentSpotAnchor: number;
  createdAt: number;
  volume24hUsd: number;
  tradeCount: number;
  swapLogs: ChartSwapLog[];
  poolAddress?: string;
}

interface OhlcPoint {
  time: UTCTimestamp;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  trades: number;
}

function formatAxisVal(
  val: number,
  mode: "mcap" | "price",
  inAnchor: boolean,
  pairTicker: string
): string {
  if (!Number.isFinite(val)) return "0";
  if (mode === "mcap") {
    if (inAnchor) {
      if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(2)}M ${pairTicker}`;
      if (val >= 1_000) return `${(val / 1_000).toFixed(2)}K ${pairTicker}`;
      return `${val.toFixed(3)} ${pairTicker}`;
    }
    if (val >= 1_000_000) return `$${(val / 1_000_000).toFixed(2)}M`;
    if (val >= 100_000) return `$${(val / 1_000).toFixed(1)}K`;
    if (val >= 1_000) return `$${Math.round(val).toLocaleString("en-US")}`;
    return formatUsd(val);
  }
  const prefix = inAnchor ? "" : "$";
  const suffix = inAnchor ? ` ${pairTicker}` : "";
  if (val === 0) return `${prefix}0${suffix}`;
  if (val < 0.0000001) return `${prefix}${val.toExponential(2)}${suffix}`;
  if (val < 0.0001) return `${prefix}${val.toFixed(8)}${suffix}`;
  if (val < 0.01) return `${prefix}${val.toFixed(6)}${suffix}`;
  if (val < 1) return `${prefix}${val.toFixed(4)}${suffix}`;
  return `${prefix}${val.toFixed(3)}${suffix}`;
}

function formatBarTime(ts: number): string {
  const d = new Date(ts * 1000);
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export function TokenChart({
  symbol,
  anchorSymbol,
  pairTicker,
  anchorPriceUsd,
  totalSupply,
  currentSpotAnchor,
  createdAt,
  volume24hUsd,
  tradeCount,
  swapLogs,
  poolAddress,
}: TokenChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);

  const [engine, setEngine] = useState<ChartEngine>(poolAddress ? "dexscreener" : "native");

  // Auto-fallback to live Native chart if DexScreener hasn't indexed a freshly launched pair yet
  useEffect(() => {
    if (!poolAddress) return;
    let alive = true;
    fetch(`https://api.dexscreener.com/latest/dex/pairs/ink/${poolAddress}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!alive) return;
        if (!Array.isArray(json?.pairs) || json.pairs.length === 0) {
          setEngine("native");
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [poolAddress]);
  const [chartStyle, setChartStyle] = useState<ChartStyle>("candles");
  const [interval, setInterval] = useState<CandleInterval>("15m");
  const [mode, setMode] = useState<"mcap" | "price">("mcap");
  const [inAnchor, setInAnchor] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [hovered, setHovered] = useState<OhlcPoint | null>(null);

  const candles = useMemo<OhlcPoint[]>(() => {
    const step = INTERVAL_SECONDS[interval];
    const mult = (mode === "mcap" ? totalSupply : 1) * (inAnchor ? 1 : anchorPriceUsd);
    const currentVal = Math.max(currentSpotAnchor * mult, 1e-12);
    const nowSec = Math.floor(Date.now() / 1000);
    const nowBucket = Math.floor(nowSec / step) * step;

    const sorted = [...swapLogs].sort((a, b) => a.timestamp - b.timestamp);

    // Group swaps into discrete time buckets first
    const swapBuckets = new Map<number, ChartSwapLog[]>();
    for (const s of sorted) {
      const b = Math.floor(s.timestamp / step) * step;
      const list = swapBuckets.get(b);
      if (list) list.push(s);
      else swapBuckets.set(b, [s]);
    }

    const minVisibleBars = 42;
    const maxTotalBars = 180;

    const earliestSwapBucket =
      sorted.length > 0 ? Math.floor(sorted[0].timestamp / step) * step : nowBucket;
    const launchBucket =
      createdAt > 0 ? Math.floor(createdAt / step) * step : nowBucket - step * minVisibleBars;

    const desiredStart = Math.min(
      earliestSwapBucket,
      launchBucket,
      nowBucket - step * minVisibleBars
    );
    const startBucket = Math.max(desiredStart, nowBucket - step * maxTotalBars);

    // Determine opening baseline before startBucket
    let prevClose = currentVal;
    if (sorted.length > 0) {
      const priorSwaps = sorted.filter((s) => s.timestamp < startBucket);
      if (priorSwaps.length > 0) {
        prevClose = Math.max(priorSwaps[priorSwaps.length - 1].spotPriceAnchor * mult, 1e-12);
      } else {
        // Use opening baseline (~$4,000 MCAP or first swap price)
        prevClose = Math.max(sorted[0].spotPriceAnchor * mult, 1e-12);
      }
    }

    const result: OhlcPoint[] = [];
    for (let t = startBucket; t <= nowBucket; t += step) {
      const list = swapBuckets.get(t);
      if (list && list.length > 0) {
        const open = prevClose;
        let high = open;
        let low = open;
        let close = open;
        let volume = 0;
        for (const s of list) {
          const val = Math.max(s.spotPriceAnchor * mult, 1e-12);
          high = Math.max(high, val);
          low = Math.min(low, val);
          close = val;
          volume += inAnchor ? s.anchorAmount : s.anchorAmount * anchorPriceUsd;
        }
        // Align final bucket with live on-chain spot
        if (t === nowBucket) {
          high = Math.max(high, currentVal);
          low = Math.min(low, currentVal);
          close = currentVal;
        }
        result.push({
          time: t as UTCTimestamp,
          open,
          high,
          low,
          close,
          volume,
          trades: list.length,
        });
        prevClose = close;
      } else {
        const close = t === nowBucket ? currentVal : prevClose;
        result.push({
          time: t as UTCTimestamp,
          open: prevClose,
          high: Math.max(prevClose, close),
          low: Math.min(prevClose, close),
          close,
          volume: 0,
          trades: 0,
        });
        prevClose = close;
      }
    }

    return result;
  }, [swapLogs, interval, mode, inAnchor, anchorPriceUsd, totalSupply, currentSpotAnchor, createdAt]);

  const latestPoint = candles[candles.length - 1] ?? null;
  const firstPoint = candles[0] ?? null;
  const activePoint = hovered ?? latestPoint;

  const overallChangePct =
    firstPoint && latestPoint && firstPoint.open > 0
      ? ((latestPoint.close - firstPoint.open) / firstPoint.open) * 100
      : 0;

  const barChangePct =
    activePoint && activePoint.open > 0
      ? ((activePoint.close - activePoint.open) / activePoint.open) * 100
      : 0;

  const chartHeight = expanded ? 560 : 440;

  useEffect(() => {
    if (engine !== "native") return;
    const el = containerRef.current;
    if (!el) return;

    const chart = createChart(el, {
      width: el.clientWidth,
      height: chartHeight,
      layout: {
        background: { type: ColorType.Solid, color: "#FFFFFF" },
        textColor: "#6B7280",
        fontFamily: "'JetBrains Mono', ui-monospace, monospace",
        fontSize: 11,
        attributionLogo: false,
      },
      grid: {
        vertLines: { color: "#F3F4F6", style: LineStyle.Solid },
        horzLines: { color: "#F3F4F6", style: LineStyle.Solid },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: "#94A3B8",
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: "#0B0D12",
        },
        horzLine: {
          color: "#94A3B8",
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: "#0B0D12",
        },
      },
      rightPriceScale: {
        borderColor: "#E6E7EC",
        scaleMargins: { top: 0.14, bottom: 0.22 },
        entireTextOnly: true,
      },
      timeScale: {
        borderColor: "#E6E7EC",
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 6,
        barSpacing: 10,
        minBarSpacing: 4,
      },
    });
    chartRef.current = chart;

    const priceFormat = {
      type: "custom" as const,
      minMove: mode === "mcap" ? 0.01 : 0.00000001,
      formatter: (price: number) => formatAxisVal(price, mode, inAnchor, pairTicker),
    };

    if (chartStyle === "candles") {
      const candleSeries = chart.addSeries(CandlestickSeries, {
        upColor: "#10B981",
        downColor: "#EF4444",
        borderUpColor: "#059669",
        borderDownColor: "#DC2626",
        wickUpColor: "#059669",
        wickDownColor: "#DC2626",
        priceLineVisible: true,
        priceLineColor: overallChangePct >= 0 ? "#059669" : "#DC2626",
        priceLineStyle: LineStyle.Dashed,
        priceLineWidth: 1,
        priceFormat,
      });

      candleSeries.setData(
        candles.map((c) => ({
          time: c.time,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
        }))
      );
    } else {
      const isUp = overallChangePct >= 0;
      const areaSeries = chart.addSeries(AreaSeries, {
        lineColor: isUp ? "#059669" : "#DC2626",
        lineWidth: 2,
        topColor: isUp ? "rgba(16, 185, 129, 0.26)" : "rgba(239, 68, 68, 0.22)",
        bottomColor: isUp ? "rgba(16, 185, 129, 0.0)" : "rgba(239, 68, 68, 0.0)",
        crosshairMarkerVisible: true,
        crosshairMarkerRadius: 4,
        crosshairMarkerBorderColor: "#FFFFFF",
        crosshairMarkerBackgroundColor: isUp ? "#059669" : "#DC2626",
        priceLineVisible: true,
        priceLineColor: isUp ? "#059669" : "#DC2626",
        priceLineStyle: LineStyle.Dashed,
        priceLineWidth: 1,
        priceFormat,
      });

      areaSeries.setData(
        candles.map((c) => ({
          time: c.time,
          value: c.close,
        }))
      );
    }

    const volumeSeries = chart.addSeries(HistogramSeries, {
      priceFormat: { type: "volume" },
      priceScaleId: "vol",
      priceLineVisible: false,
      lastValueVisible: false,
    });

    chart.priceScale("vol").applyOptions({
      scaleMargins: { top: 0.82, bottom: 0 },
    });

    volumeSeries.setData(
      candles.map((c) => ({
        time: c.time,
        value: c.volume,
        color: c.close >= c.open ? "rgba(16, 185, 129, 0.30)" : "rgba(239, 68, 68, 0.28)",
      }))
    );

    chart.timeScale().fitContent();

    const candleMap = new Map(candles.map((c) => [c.time, c]));
    chart.subscribeCrosshairMove((param) => {
      if (!param.time) {
        setHovered(null);
        return;
      }
      const found = candleMap.get(param.time as UTCTimestamp) ?? null;
      setHovered(found);
    });

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 0) {
          chart.applyOptions({ width: Math.floor(entry.contentRect.width) });
        }
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      chart.remove();
      chartRef.current = null;
    };
  }, [engine, chartStyle, candles, mode, inAnchor, pairTicker, chartHeight, overallChangePct]);

  const dexEmbedUrl = poolAddress
    ? `https://dexscreener.com/ink/${poolAddress}?embed=1&loadChartSettings=0&trades=0&tabs=0&info=0&chartLeftToolbar=0&chartTheme=light&theme=light&chartStyle=${
        chartStyle === "candles" ? "1" : "3"
      }&chartType=${mode === "mcap" ? "mc" : "usd"}&interval=15`
    : null;

  return (
    <section
      className={`${
        expanded ? "lg:col-span-5" : "lg:col-span-3"
      } swiss-card rounded-3xl p-4 sm:p-5 flex flex-col justify-between transition-all`}
    >
      {/* Header: Live Value + Engine / Style Switches */}
      <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[#F0F1F4]">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
              ${symbol} / {pairTicker}
            </span>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
              {mode === "mcap" ? "Market Cap" : "Spot Price"}
            </span>
          </div>
          {latestPoint && (
            <div className="flex items-baseline gap-2">
              <span className="text-xl sm:text-2xl font-bold font-mono tracking-tight text-[#0B0D12]">
                {formatAxisVal(latestPoint.close, mode, inAnchor, pairTicker)}
              </span>
              <span
                className={`text-xs font-mono font-semibold px-2 py-0.5 rounded-full ${
                  overallChangePct >= 0
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-red-50 text-red-600"
                }`}
              >
                {overallChangePct >= 0 ? "+" : ""}
                {overallChangePct.toFixed(2)}%
              </span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {/* Engine Toggle: TradingView (DexScreener) vs Native */}
          {poolAddress && (
            <div className="inline-flex items-center gap-0.5 p-1 rounded-xl bg-[#F3F4F6]">
              <button
                type="button"
                onClick={() => setEngine("dexscreener")}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition ${
                  engine === "dexscreener"
                    ? "bg-white text-[#0B0D12] shadow-2xs"
                    : "text-[#6B7280] hover:text-[#0B0D12]"
                }`}
              >
                TradingView
              </button>
              <button
                type="button"
                onClick={() => setEngine("native")}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition ${
                  engine === "native"
                    ? "bg-white text-[#0B0D12] shadow-2xs"
                    : "text-[#6B7280] hover:text-[#0B0D12]"
                }`}
              >
                Native
              </button>
            </div>
          )}

          {/* Chart Style: Candles vs Area */}
          {engine === "native" && (
            <div className="inline-flex items-center gap-0.5 p-1 rounded-xl bg-[#F3F4F6]">
              <button
                type="button"
                title="Candlestick"
                onClick={() => setChartStyle("candles")}
                className={`p-1.5 rounded-lg transition ${
                  chartStyle === "candles"
                    ? "bg-white text-[#0B0D12] shadow-2xs"
                    : "text-[#6B7280] hover:text-[#0B0D12]"
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Area / Line"
                onClick={() => setChartStyle("area")}
                className={`p-1.5 rounded-lg transition ${
                  chartStyle === "area"
                    ? "bg-white text-[#0B0D12] shadow-2xs"
                    : "text-[#6B7280] hover:text-[#0B0D12]"
                }`}
              >
                <TrendingUp className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Expand / Collapse */}
          <button
            type="button"
            title={expanded ? "Collapse chart" : "Expand chart"}
            onClick={() => setExpanded((v) => !v)}
            className="hidden lg:inline-flex items-center justify-center p-2 rounded-xl bg-[#F3F4F6] text-[#525866] hover:text-[#0B0D12] transition"
          >
            {expanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Controls Toolbar (Native Mode) */}
      {engine === "native" && (
        <div className="flex flex-wrap items-center justify-between gap-2 py-2.5 border-b border-[#F5F6F8]">
          <div className="flex items-center gap-1.5 flex-wrap">
            <div className="inline-flex items-center gap-0.5 p-1 rounded-xl bg-[#F3F4F6]">
              {(["1m", "5m", "15m", "1h", "4h", "1d"] as CandleInterval[]).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setInterval(k)}
                  className={`px-2 py-1 rounded-lg text-[11px] font-semibold font-mono transition ${
                    interval === k
                      ? "bg-white text-[#0B0D12] shadow-2xs"
                      : "text-[#6B7280] hover:text-[#0B0D12]"
                  }`}
                >
                  {k.toUpperCase()}
                </button>
              ))}
            </div>

            <div className="inline-flex items-center gap-0.5 p-1 rounded-xl bg-[#F3F4F6]">
              {(["mcap", "price"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold uppercase transition ${
                    mode === m
                      ? "bg-white text-[#0B0D12] shadow-2xs"
                      : "text-[#6B7280] hover:text-[#0B0D12]"
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setInAnchor((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border transition ${
                inAnchor
                  ? "bg-emerald-50 border-emerald-300 text-emerald-800"
                  : "bg-white border-[#E2E4EA] text-[#525866] hover:text-[#0B0D12]"
              }`}
            >
              <StockBadge symbol={anchorSymbol} size="xs" />
              {inAnchor ? pairTicker : "USD"}
            </button>

            <button
              type="button"
              title="Reset zoom"
              onClick={() => chartRef.current?.timeScale().fitContent()}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold bg-white border border-[#E2E4EA] text-[#525866] hover:text-[#0B0D12] transition"
            >
              <RotateCcw className="w-3 h-3" />
              Fit
            </button>
          </div>
        </div>
      )}

      {/* Live OHLCV Legend Strip (Native Mode) */}
      {engine === "native" && activePoint && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-[11px] font-mono text-[#6B7280]">
          <span className="text-[#8A909E]">{formatBarTime(Number(activePoint.time))}</span>
          <span>
            O <strong className="text-[#0B0D12]">{formatAxisVal(activePoint.open, mode, inAnchor, pairTicker)}</strong>
          </span>
          <span>
            H <strong className="text-emerald-700">{formatAxisVal(activePoint.high, mode, inAnchor, pairTicker)}</strong>
          </span>
          <span>
            L <strong className="text-red-600">{formatAxisVal(activePoint.low, mode, inAnchor, pairTicker)}</strong>
          </span>
          <span>
            C <strong className="text-[#0B0D12]">{formatAxisVal(activePoint.close, mode, inAnchor, pairTicker)}</strong>
          </span>
          <span className={barChangePct >= 0 ? "text-emerald-600 font-semibold" : "text-red-600 font-semibold"}>
            {barChangePct >= 0 ? "+" : ""}
            {barChangePct.toFixed(2)}%
          </span>
          {activePoint.volume > 0 && (
            <span>
              Vol{" "}
              <strong className="text-[#0B0D12]">
                {inAnchor
                  ? `${activePoint.volume.toFixed(4)} ${pairTicker}`
                  : formatUsd(activePoint.volume)}
              </strong>
            </span>
          )}
        </div>
      )}

      {/* Chart Canvas Area */}
      <div
        className="relative w-full rounded-2xl overflow-hidden border border-[#ECEEF2] bg-white mt-1"
        style={{ height: `${chartHeight}px` }}
      >
        {engine === "native" ? (
          <>
            <div ref={containerRef} className="w-full h-full" />
            {swapLogs.length === 0 && (
              <div className="absolute top-3 left-3 pointer-events-none">
                <span className="px-2.5 py-1 rounded-full bg-white/95 border border-[#E6E7EC] text-[10px] font-medium text-[#6B7280] shadow-2xs">
                  Opening baseline · Live candles plot automatically on swaps
                </span>
              </div>
            )}
          </>
        ) : dexEmbedUrl ? (
          <iframe
            src={dexEmbedUrl}
            title={`${symbol} TradingView Chart`}
            className="w-full h-full border-0"
            allow="clipboard-write"
          />
        ) : null}
      </div>

      {/* Footer Metrics */}
      <div className="mt-3 pt-3 border-t border-[#F0F1F4] flex flex-wrap items-center justify-between gap-2 text-xs text-[#6B7280]">
        <div className="flex items-center gap-4">
          <span>
            Volume: <strong className="text-[#0B0D12] font-mono">{formatUsd(volume24hUsd)}</strong>
          </span>
          <span>
            On-Chain Swaps: <strong className="text-[#0B0D12] font-mono">{tradeCount}</strong>
          </span>
        </div>

        {poolAddress && (
          <a
            href={`https://dexscreener.com/ink/${poolAddress}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:underline"
          >
            DexScreener
            <ExternalLink className="w-3 h-3" />
          </a>
        )}
      </div>
    </section>
  );
}
