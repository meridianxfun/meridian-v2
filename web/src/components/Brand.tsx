import { BadgeCheck } from "lucide-react";
import { getStockMeta } from "../config/stocks";

export const OFFICIAL_TOKEN_ADDRESSES = new Set<string>([
  "0xe7d95af2a587407fcefc732c8755c3a693bf37e6", // $MRDN — Official MERIDIAN Token
]);

export function isOfficialToken(address?: string | null): boolean {
  if (!address) return false;
  return OFFICIAL_TOKEN_ADDRESSES.has(address.toLowerCase());
}

export function OfficialTokenBadge({
  compact = false,
  className = "",
}: {
  compact?: boolean;
  className?: string;
}) {
  if (compact) {
    return (
      <span
        title="Official MERIDIAN Token"
        className={`inline-flex items-center shrink-0 ${className}`}
      >
        <BadgeCheck className="w-3.5 h-3.5 text-emerald-600 fill-emerald-50" />
      </span>
    );
  }
  return (
    <span
      title="Official MERIDIAN Ecosystem Token"
      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#0B0D12] text-white text-[10px] font-semibold tracking-wide shadow-2xs shrink-0 ${className}`}
    >
      <BadgeCheck className="w-3 h-3 text-emerald-400 shrink-0" />
      Official
    </span>
  );
}

const TOKEN_LOCAL_IMAGES: Record<string, string> = {
  AI: "/images/token-ai.webp",
  DEEP: "/images/token-deep.webp",
  STRATEGY: "/images/token-strategy.webp",
  ASTEROID: "/images/token-asteroid.webp",
  MONITOR: "/images/token-monitor.webp",
  ICOIN: "/images/token-icoin.webp",
  LATTE: "/images/token-latte.webp",
  ENERGY: "/images/token-energy.webp",
};

export function OnyxWordmark({ className = "text-base" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 select-none group ${className}`}>
      <svg
        viewBox="0 0 68 68"
        className="w-7 h-7 shrink-0 transition-transform duration-300 group-hover:scale-105"
        fill="none"
      >
        <rect width="68" height="68" rx="18" fill="#0B0D12" />
        <circle cx="34" cy="34" r="19" stroke="#FFFFFF" strokeWidth="3.2" />
        <ellipse cx="34" cy="34" rx="8.5" ry="19" stroke="#FFFFFF" strokeWidth="2.6" className="meridian-orbit-ring" />
        <line x1="15" y1="34" x2="53" y2="34" stroke="#FFFFFF" strokeWidth="2.4" />
        <circle cx="34" cy="34" r="3.6" fill="#10B981" className="meridian-pulse-dot" />
      </svg>
      <span className="font-bold tracking-[0.18em] text-[#0B0D12]">MERIDIAN</span>
    </span>
  );
}

export function StockBadge({
  symbol,
  size = "sm",
  showLabel = false,
}: {
  symbol: string;
  size?: "xs" | "sm" | "md" | "lg";
  showLabel?: boolean;
}) {
  const meta = getStockMeta(symbol);
  const dims =
    size === "xs"
      ? "w-4 h-4 text-[7px]"
      : size === "sm"
      ? "w-5 h-5 text-[8px]"
      : size === "md"
      ? "w-8 h-8 text-[10px]"
      : "w-11 h-11 text-xs";

  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        className={`inline-flex items-center justify-center rounded-full overflow-hidden font-bold tracking-tight shrink-0 ring-1 ring-black/10 shadow-sm ${dims}`}
        style={{
          background: meta.logo ? meta.bg : meta.color,
          color: "#ffffff",
        }}
        title={`${meta.name} (${meta.symbol})`}
      >
        {meta.logo ? (
          <img
            src={meta.logo}
            alt={meta.name}
            className={`w-full h-full ${meta.logoPad ? "object-contain p-1" : "object-cover"}`}
            decoding="async"
          />
        ) : (
          meta.symbol.slice(0, 3)
        )}
      </span>
      {showLabel && <span className="text-xs font-semibold text-[#0B0D12]">{meta.symbol}</span>}
    </span>
  );
}

export function TokenAvatar({
  symbol,
  imageURI,
  size = "md",
}: {
  symbol: string;
  imageURI?: string;
  size?: "sm" | "md" | "lg" | "xl";
}) {
  const dims =
    size === "sm"
      ? "w-9 h-9 text-xs"
      : size === "md"
      ? "w-12 h-12 text-sm"
      : size === "lg"
      ? "w-16 h-16 text-lg"
      : "w-20 h-20 text-xl";

  const localArt = TOKEN_LOCAL_IMAGES[symbol.toUpperCase()];
  const hasCustomImage = Boolean(
    imageURI && (imageURI.startsWith("http") || imageURI.startsWith("data:image/"))
  );
  const src = hasCustomImage ? imageURI : localArt;

  if (src) {
    return (
      <div className={`${dims} rounded-2xl overflow-hidden ring-1 ring-black/10 bg-[#0B0D12] shrink-0 shadow-sm`}>
        <img src={src} alt={symbol} className="w-full h-full object-cover" decoding="async" />
      </div>
    );
  }

  return (
    <div
      className={`${dims} rounded-2xl flex items-center justify-center font-bold tracking-tight ring-1 ring-black/10 bg-[#F3F4F6] text-[#0B0D12] shrink-0`}
    >
      {symbol.slice(0, 3).toUpperCase()}
    </div>
  );
}

export function formatUsd(value: number): string {
  if (!Number.isFinite(value) || value === 0) return "$0.00";
  if (value >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(2)}B`;
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(2)}K`;
  if (value >= 1) return `$${value.toFixed(2)}`;
  if (value >= 0.01) return `$${value.toFixed(4)}`;
  return `$${value.toFixed(6)}`;
}

export function formatCompact(value: number): string {
  if (!Number.isFinite(value) || value === 0) return "0";
  if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(2)}B`;
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(2)}K`;
  return value.toFixed(2);
}

export function shortAddr(addr: string): string {
  if (!addr || addr.length < 10) return addr;
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}
