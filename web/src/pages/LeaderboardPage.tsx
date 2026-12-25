import { useState, useEffect, useMemo } from "react";
import { Link } from "react-router-dom";
import { formatEther, type Address } from "viem";
import {
  ArrowLeft,
  Award,
  Crown,
  ExternalLink,
  Flame,
  ShieldCheck,
  Sparkles,
  Trophy,
  Users,
} from "lucide-react";
import { useLaunchpadData } from "../hooks/useLaunchpadData";
import { useWallet } from "../context/WalletContext";
import { MERIDIAN_STAKING_ABI } from "../config/abis";
import { formatUsd } from "../components/Brand";
import { InkAddress } from "../components/InkAddress";

const MRDN_ADDRESS = "0xe7d95AF2A587407fCEfc732c8755c3A693bf37E6" as Address;
const STAKING_ADDRESS = "0xc2842f9e1a65c846cdb362d55fdb2e65a100577a" as Address;
const STAKED_TOPIC0 = "0x9e71bc8eea02a63969f509818f2dafb9254532904319f9dbda79b67bd34a5f3d";
const EXCLUDED_ADDRS = new Set([
  "0x000000000000000000000000000000000000dead",
  "0x5555457620132d1f6ed8f33a9931a7a773efefe7", // MRDN V4 pool
  "0x7c504193ce1ac4ae4c54187cb7ce526c135c88bc", // Factory
  "0xc2842f9e1a65c846cdb362d55fdb2e65a100577a", // MeridianStaking (broken out per individual staker)
]);

interface HolderRow {
  address: string;
  heldBalance: number;
  stakedBalance: number;
  balance: number;
  pct: number;
  heldPoints: number;
  stakedPoints: number;
  points: number;
}

function fmtCompact(n: number) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return n.toFixed(0);
}

export function LeaderboardPage() {
  const { tokens } = useLaunchpadData();
  const { address, publicClient } = useWallet();
  const [tab, setTab] = useState<"holders" | "stakers" | "creators" | "tokens">("holders");
  const [holders, setHolders] = useState<HolderRow[]>([]);
  const [loadingHolders, setLoadingHolders] = useState(true);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        // 1. Fetch ERC-20 $MRDN holders + MeridianStaking Staked event logs in parallel
        const [holdersRes, stakerAddrs] = await Promise.all([
          fetch(`https://explorer.inkonchain.com/api/v2/tokens/${MRDN_ADDRESS}/holders`)
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null),
          (async () => {
            const seen = new Set<string>();
            let nextUrl: string | null =
              `https://explorer.inkonchain.com/api/v2/addresses/${STAKING_ADDRESS}/logs`;
            for (let page = 0; page < 3 && nextUrl; page++) {
              const res = await fetch(nextUrl).catch(() => null);
              if (!res || !res.ok) break;
              const data: any = await res.json();
              for (const item of data?.items || []) {
                const t0 = String(item?.topics?.[0] || "").toLowerCase();
                const t1 = String(item?.topics?.[1] || "");
                if (t0 === STAKED_TOPIC0 && t1.length >= 42) {
                  seen.add(("0x" + t1.slice(-40)).toLowerCase());
                }
              }
              const np = data?.next_page_params;
              if (np) {
                const qs = new URLSearchParams(
                  Object.entries(np).map(([k, v]) => [k, String(v)])
                ).toString();
                nextUrl = `https://explorer.inkonchain.com/api/v2/addresses/${STAKING_ADDRESS}/logs?${qs}`;
              } else {
                nextUrl = null;
              }
            }
            if (address) seen.add(address.toLowerCase());
            return Array.from(seen) as Address[];
          })(),
        ]);

        // 2. Read live on-chain stakedBalance for every staker via Multicall3
        const stakedMap = new Map<string, number>();
        if (stakerAddrs.length > 0) {
          try {
            const res = await publicClient.multicall({
              contracts: stakerAddrs.map((u) => ({
                address: STAKING_ADDRESS,
                abi: MERIDIAN_STAKING_ABI,
                functionName: "stakedBalance" as const,
                args: [u] as const,
              })) as any,
              multicallAddress: "0xcA11bde05977b3631167028862bE2a173976CA11",
              allowFailure: true,
            });
            stakerAddrs.forEach((u, idx) => {
              const r = res[idx];
              if (r?.status === "success") {
                const bal = Number(formatEther(r.result as bigint));
                if (bal > 0.01) stakedMap.set(u.toLowerCase(), bal);
              }
            });
          } catch {}
        }

        // 3. Merge held $MRDN (1x) + staked $MRDN (3x) per individual wallet
        const merged = new Map<string, { address: string; held: number; staked: number }>();

        for (const it of holdersRes?.items || []) {
          const addr = String(it.address?.hash || "");
          const key = addr.toLowerCase();
          if (!addr || EXCLUDED_ADDRS.has(key)) continue;
          const bal = Number(formatEther(BigInt(it.value || "0")));
          if (bal <= 1) continue;
          merged.set(key, { address: addr, held: bal, staked: stakedMap.get(key) || 0 });
        }

        // Ensure stakers who staked 100% of their $MRDN (0 wallet balance) are included!
        for (const [key, stakedBal] of stakedMap.entries()) {
          if (EXCLUDED_ADDRS.has(key)) continue;
          const existing = merged.get(key);
          if (existing) {
            existing.staked = stakedBal;
          } else {
            merged.set(key, { address: key, held: 0, staked: stakedBal });
          }
        }

        const rows: HolderRow[] = Array.from(merged.values())
          .map((item) => {
            const total = item.held + item.staked;
            const heldPoints = Math.round(item.held / 1000);
            const stakedPoints = Math.round((item.staked / 1000) * 3);
            return {
              address: item.address,
              heldBalance: item.held,
              stakedBalance: item.staked,
              balance: total,
              pct: (total / 1_000_000_000) * 100,
              heldPoints,
              stakedPoints,
              points: heldPoints + stakedPoints,
            };
          })
          .filter((r) => r.balance > 1)
          .sort((a, b) => b.points - a.points)
          .slice(0, 50);

        if (alive) setHolders(rows);
      } catch {
      } finally {
        if (alive) setLoadingHolders(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [address, publicClient]);

  const stakerRows = useMemo(
    () =>
      holders
        .filter((h) => h.stakedBalance > 0)
        .sort((a, b) => b.stakedPoints - a.stakedPoints),
    [holders]
  );

  const creators = useMemo(() => {
    const map = new Map<
      string,
      { creator: string; launches: number; volumeUsd: number; feesUsd: number; points: number }
    >();
    for (const t of tokens) {
      const k = t.creator.toLowerCase();
      const cur = map.get(k) || {
        creator: t.creator,
        launches: 0,
        volumeUsd: 0,
        feesUsd: 0,
        points: 0,
      };
      cur.launches += 1;
      cur.volumeUsd += t.volume24hUsd;
      cur.feesUsd += t.claimedFeesUsd + t.unclaimedFeesUsd;
      cur.points = Math.round(cur.launches * 500 + cur.feesUsd * 25 + cur.volumeUsd * 0.5);
      map.set(k, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.points - a.points);
  }, [tokens]);

  const topTokens = useMemo(
    () => [...tokens].sort((a, b) => b.volume24hUsd - a.volume24hUsd || b.fdvUsd - a.fdvUsd),
    [tokens]
  );

  const myHolderRank = address
    ? holders.findIndex((h) => h.address.toLowerCase() === address.toLowerCase()) + 1
    : 0;
  const myHolderRow = myHolderRank > 0 ? holders[myHolderRank - 1] : null;

  return (
    <main className="w-full max-w-6xl mx-auto px-4 sm:px-6 pt-8 sm:pt-12 pb-16 space-y-10">
      <div className="space-y-4">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6B7280] hover:text-[#0B0D12] transition"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to markets
        </Link>

        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-700">
              <Sparkles className="w-3.5 h-3.5" />
              SEASON 1 LIVE · ON-CHAIN MERIDIAN POINTS
            </div>
            <h1 className="font-serif text-4xl sm:text-5xl tracking-tight text-[#0B0D12]">
              Leaderboard &amp; <em className="italic text-[#059669]">Points</em>
            </h1>
            <p className="text-sm text-[#525866] leading-relaxed">
              Earn Season 1 Points automatically on Ink Mainnet by holding or staking{" "}
              <span className="font-semibold text-[#0B0D12]">$MRDN (3× boost)</span>, trading
              launches, or deploying top-performing tokens.
            </p>
          </div>

          <Link
            to="/stake"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-[#0B0D12] text-white text-xs font-semibold hover:bg-[#1F2430] transition self-start md:self-auto"
          >
            <Trophy className="w-3.5 h-3.5 text-emerald-400" />
            Boost 3× via Staking
          </Link>
        </div>
      </div>

      {/* Points Formula Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-white border border-[#E6E7EC] p-4">
          <div className="text-[11px] font-semibold text-emerald-700">Hold $MRDN</div>
          <div className="mt-1 text-xl font-bold font-mono text-[#0B0D12]">1 pt / 1K</div>
          <div className="text-[11px] text-[#6B7280] mt-0.5">Tracked live on Ink</div>
        </div>
        <div className="rounded-2xl bg-white border border-[#E6E7EC] p-4">
          <div className="text-[11px] font-semibold text-emerald-700">Stake $MRDN</div>
          <div className="mt-1 text-xl font-bold font-mono text-emerald-600">3× Boost</div>
          <div className="text-[11px] text-[#6B7280] mt-0.5">+ Real WETH yield</div>
        </div>
        <div className="rounded-2xl bg-white border border-[#E6E7EC] p-4">
          <div className="text-[11px] font-semibold text-[#0B0D12]">Launch Token</div>
          <div className="mt-1 text-xl font-bold font-mono text-[#0B0D12]">+500 pts</div>
          <div className="text-[11px] text-[#6B7280] mt-0.5">+25 pts per $1 fee</div>
        </div>
        <div className="rounded-2xl bg-[#0B0D12] text-white p-4">
          <div className="text-[11px] text-white/65">Your Season 1 Rank</div>
          <div className="mt-1 text-xl font-bold font-mono text-emerald-400">
            {myHolderRank > 0 ? `#${myHolderRank}` : address ? "Unranked" : "Connect"}
          </div>
          <div className="text-[11px] font-mono text-white/60 mt-0.5">
            {myHolderRow ? `${myHolderRow.points.toLocaleString()} pts` : "Hold or stake $MRDN"}
          </div>
        </div>
      </div>

      {/* Season 1 Snapshot & Distribution Note */}
      <div className="rounded-2xl bg-[#FAFAF8] border border-[#E6E7EC] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#525866]">
        <span>
          <span className="font-semibold text-[#0B0D12]">Season 1 Points Formula:</span>{" "}
          Holding earns <span className="font-mono font-semibold text-[#0B0D12]">1 pt / 1K $MRDN</span> · Staking earns{" "}
          <span className="font-mono font-semibold text-emerald-700">3 pts / 1K $MRDN (3× boost)</span>. Distributed via verified on-chain snapshots at Season 1 close.
        </span>
      </div>

      {/* Tabs */}
      <div className="space-y-4">
        <div className="inline-flex flex-wrap rounded-2xl sm:rounded-full bg-white border border-[#E6E7EC] p-1 gap-1">
          {[
            ["holders", "Holders & Stakers", Users],
            ["stakers", `3× Stakers (${stakerRows.length})`, ShieldCheck],
            ["creators", "Top Creators", Award],
            ["tokens", "Top Launches", Crown],
          ].map(([key, label, Icon]: any) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition ${
                tab === key
                  ? "bg-[#0B0D12] text-white"
                  : "text-[#525866] hover:text-[#0B0D12]"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          ))}
        </div>

        <div className="rounded-3xl bg-white border border-[#E6E7EC] overflow-hidden">
          {(tab === "holders" || tab === "stakers") && (
            <div className="divide-y divide-[#F0F1F4]">
              {loadingHolders ? (
                <div className="p-10 text-center text-xs text-[#6B7280]">
                  Loading live $MRDN holders &amp; on-chain stakers from Ink Mainnet…
                </div>
              ) : (tab === "stakers" ? stakerRows : holders).length === 0 ? (
                <div className="p-10 text-center text-xs text-[#6B7280]">
                  No active stakers found yet.
                </div>
              ) : (
                (tab === "stakers" ? stakerRows : holders).map((h, i) => {
                  const isMe =
                    Boolean(address) && h.address.toLowerCase() === address!.toLowerCase();
                  const displayPts = tab === "stakers" ? h.stakedPoints : h.points;
                  return (
                    <div
                      key={h.address}
                      className="px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3 hover:bg-[#FAFAF8] transition"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold font-mono shrink-0 ${
                            i === 0
                              ? "bg-amber-100 text-amber-800"
                              : i === 1
                              ? "bg-slate-100 text-slate-700"
                              : i === 2
                              ? "bg-orange-100 text-orange-800"
                              : "bg-[#F3F4F6] text-[#6B7280]"
                          }`}
                        >
                          {i + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <a
                              href={`https://explorer.inkonchain.com/address/${h.address}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-mono font-semibold text-[#0B0D12] hover:text-emerald-700"
                            >
                              <InkAddress address={h.address} showAvatar avatarSize={18} />
                              <ExternalLink className="w-3 h-3 text-[#9CA3AF]" />
                            </a>
                            {h.stakedBalance > 0 && (
                              <span className="px-1.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[10px] font-semibold text-emerald-700">
                                3× Staker
                              </span>
                            )}
                            {isMe && (
                              <span className="px-1.5 py-0.5 rounded-full bg-[#0B0D12] text-[10px] font-semibold text-white">
                                YOU
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] font-mono text-[#6B7280] mt-0.5">
                            {tab === "stakers" ? (
                              <>
                                {fmtCompact(h.stakedBalance)} $MRDN staked (
                                {((h.stakedBalance / 1_000_000_000) * 100).toFixed(2)}%)
                              </>
                            ) : h.stakedBalance > 0 && h.heldBalance > 0 ? (
                              <>
                                {fmtCompact(h.stakedBalance)} staked (3×) · {fmtCompact(h.heldBalance)} held
                              </>
                            ) : h.stakedBalance > 0 ? (
                              <>
                                {fmtCompact(h.stakedBalance)} $MRDN staked ({h.pct.toFixed(2)}%)
                              </>
                            ) : (
                              <>
                                {fmtCompact(h.heldBalance)} $MRDN ({h.pct.toFixed(2)}%)
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="text-sm font-bold font-mono text-emerald-700 tabular-nums">
                          {displayPts.toLocaleString()} pts
                        </div>
                        <div className="text-[10px] text-[#6B7280]">
                          {h.stakedBalance > 0 ? "3× Staking Boost" : "1× Holding"}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {tab === "creators" && (
            <div className="divide-y divide-[#F0F1F4]">
              {creators.map((c, i) => (
                <div
                  key={c.creator}
                  className="px-6 py-3.5 flex items-center justify-between gap-4 hover:bg-[#FAFAF8] transition"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-7 h-7 rounded-full bg-[#F3F4F6] text-[#0B0D12] flex items-center justify-center text-xs font-bold font-mono shrink-0">
                      {i + 1}
                    </span>
                    <div className="min-w-0">
                      <a
                        href={`https://explorer.inkonchain.com/address/${c.creator}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-mono font-semibold text-[#0B0D12] hover:text-emerald-700"
                      >
                        <InkAddress address={c.creator} showAvatar avatarSize={18} />
                        <ExternalLink className="w-3 h-3 text-[#9CA3AF]" />
                      </a>
                      <div className="text-[11px] font-mono text-[#6B7280]">
                        {c.launches} launches · 24h Vol {formatUsd(c.volumeUsd)} · Fees{" "}
                        {formatUsd(c.feesUsd)}
                      </div>
                    </div>
                  </div>
                  <div className="text-sm font-bold font-mono text-emerald-700 shrink-0">
                    {c.points.toLocaleString()} pts
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === "tokens" && (
            <div className="divide-y divide-[#F0F1F4]">
              {topTokens.map((t, i) => (
                <Link
                  key={t.address}
                  to={`/tokens/${t.address}`}
                  className="px-6 py-3.5 flex items-center justify-between gap-4 hover:bg-[#FAFAF8] transition"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-7 h-7 rounded-full bg-[#F3F4F6] text-[#0B0D12] flex items-center justify-center text-xs font-bold font-mono shrink-0">
                      {i + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#0B0D12]">
                        ${t.symbol}{" "}
                        <span className="text-xs font-normal text-[#6B7280]">{t.name}</span>
                      </div>
                      <div className="text-[11px] font-mono text-[#6B7280] inline-flex items-center gap-2">
                        <span>MCAP {formatUsd(t.fdvUsd)}</span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-0.5 text-orange-600">
                          <Flame className="w-3 h-3" /> {fmtCompact(t.totalTokensBurned)} burned
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-sm font-bold font-mono text-[#0B0D12]">
                      {formatUsd(t.volume24hUsd)}
                    </div>
                    <div className="text-[10px] text-[#6B7280]">24h volume</div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
