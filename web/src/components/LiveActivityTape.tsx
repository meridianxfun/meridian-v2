import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { type Address, formatEther } from "viem";
import { Flame, Lock, Sparkles, TrendingUp, BarChart3 } from "lucide-react";
import { useLaunchpadData } from "../hooks/useLaunchpadData";
import { useWallet } from "../context/WalletContext";
import { ANCHOR_TOKEN_ABI, MERIDIAN_STAKING_ABI } from "../config/abis";
import { formatCompact, formatUsd } from "./Brand";

const MRDN_ADDR = "0xe7d95AF2A587407fCEfc732c8755c3A693bf37E6" as Address;
const STAKING_ADDR = "0xc2842f9e1a65c846cdb362d55fdb2e65a100577a" as Address;
const DEAD_ADDR = "0x000000000000000000000000000000000000dEaD" as Address;

interface TapeItem {
  id: string;
  to: string;
  kind: "burn" | "stake" | "hot" | "launch" | "analytics";
  badge: string;
  text: string;
  accent?: string;
}

export function LiveActivityTape() {
  const { publicClient } = useWallet();
  const { tokens } = useLaunchpadData();
  const [mrdnBurned, setMrdnBurned] = useState<number>(0);
  const [mrdnStaked, setMrdnStaked] = useState<number>(0);

  useEffect(() => {
    if (!publicClient) return;
    let cancelled = false;
    (async () => {
      try {
        const [bRaw, sRaw] = await Promise.all([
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
        if (cancelled) return;
        const b = Number(formatEther(bRaw as bigint));
        const s = Number(formatEther(sRaw as bigint));
        if (b > 0) setMrdnBurned(b);
        if (s > 0) setMrdnStaked(s);
      } catch {
        // non-blocking
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [publicClient]);

  const items = useMemo<TapeItem[]>(() => {
    const out: TapeItem[] = [];

    if (mrdnBurned > 0) {
      out.push({
        id: "mrdn-burn",
        to: "/burn",
        kind: "burn",
        badge: "BURN",
        text: `$MRDN ${formatCompact(mrdnBurned)} burned (${((mrdnBurned / 1e9) * 100).toFixed(2)}%)`,
      });
    }

    if (mrdnStaked > 0) {
      out.push({
        id: "mrdn-stake",
        to: "/stake",
        kind: "stake",
        badge: "STAKE 3×",
        text: `$MRDN ${formatCompact(mrdnStaked)} staked on Ink`,
      });
    }

    const byVol = [...tokens]
      .sort((a, b) => b.volume24hUsd - a.volume24hUsd || b.fdvUsd - a.fdvUsd)
      .slice(0, 6);

    for (const tk of byVol) {
      out.push({
        id: `hot-${tk.address}`,
        to: `/tokens/${tk.address}`,
        kind: "hot",
        badge: `$${tk.symbol}`,
        text:
          tk.volume24hUsd > 0
            ? `MCAP ${formatUsd(tk.fdvUsd)} · 24h ${formatUsd(tk.volume24hUsd)}`
            : `MCAP ${formatUsd(tk.fdvUsd)} · ${tk.anchorSymbol} V4`,
      });
    }

    const newest = [...tokens]
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 3);

    for (const tk of newest) {
      out.push({
        id: `new-${tk.address}`,
        to: `/tokens/${tk.address}`,
        kind: "launch",
        badge: "NEW",
        text: `$${tk.symbol}/${tk.anchorSymbol} live on Ink V4`,
      });
    }

    const ecoBurn = tokens.reduce((s, tk) => s + (tk.totalTokensBurned || 0), 0);
    if (ecoBurn > 0) {
      out.push({
        id: "eco-analytics",
        to: "/analytics",
        kind: "analytics",
        badge: "ANALYTICS",
        text: `${tokens.length} V4 pools · ${formatCompact(ecoBurn)} ecosystem tokens burned`,
      });
    }

    if (out.length === 0) {
      return [
        {
          id: "fallback-1",
          to: "/analytics",
          kind: "analytics",
          badge: "INK MAINNET",
          text: "MERIDIAN Permissionless V4 Launchpad · 32+ Pairs · 100% On-Chain",
        },
        {
          id: "fallback-2",
          to: "/stake",
          kind: "stake",
          badge: "STAKE 3×",
          text: "Stake $MRDN for dual WETH + $MRDN rewards & 3× Season 1 Points",
        },
        {
          id: "fallback-3",
          to: "/pools",
          kind: "hot",
          badge: "CLMM LP",
          text: "Farm 1% V4 pools with tight range presets on meridianx.fun/pools",
        },
      ];
    }

    return out;
  }, [tokens, mrdnBurned, mrdnStaked]);

  const renderBadgeIcon = (kind: TapeItem["kind"]) => {
    if (kind === "burn") return <Flame className="w-3 h-3 text-orange-500 shrink-0" />;
    if (kind === "stake") return <Lock className="w-3 h-3 text-emerald-600 shrink-0" />;
    if (kind === "launch") return <Sparkles className="w-3 h-3 text-violet-600 shrink-0" />;
    if (kind === "analytics") return <BarChart3 className="w-3 h-3 text-[#0B0D12] shrink-0" />;
    return <TrendingUp className="w-3 h-3 text-emerald-600 shrink-0" />;
  };

  return (
    <div
      aria-label="Live on-chain activity"
      className="relative z-20 w-full border-b border-[#E6E7EC] bg-white/85 backdrop-blur-md overflow-hidden"
    >
      <div className="flex items-center h-9">
        {/* Static Live Label */}
        <Link
          to="/analytics"
          className="relative z-10 shrink-0 h-full px-3 sm:px-4 bg-[#FAFAF8] border-r border-[#E6E7EC] flex items-center gap-1.5 text-[11px] font-bold tracking-wider uppercase text-[#0B0D12] hover:text-emerald-700 transition"
        >
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
          <span className="hidden sm:inline">LIVE INK</span>
          <span className="sm:hidden">LIVE</span>
        </Link>

        {/* Infinite Smooth Marquee */}
        <div className="flex-1 overflow-hidden relative">
          <div className="meridian-tape-track flex items-center gap-2.5 whitespace-nowrap py-1">
            {[...items, ...items].map((item, idx) => (
              <Link
                key={`${item.id}-${idx}`}
                to={item.to}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#FAFAF8] hover:bg-[#F3F4F6] border border-[#ECEEF2] text-[11px] text-[#0B0D12] transition shrink-0"
              >
                {renderBadgeIcon(item.kind)}
                <span className="font-mono font-bold text-[#0B0D12]">{item.badge}</span>
                <span className="text-[#525866] font-mono">{item.text}</span>
              </Link>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
