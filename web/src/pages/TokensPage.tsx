import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { TokenExplorer } from "../components/TokenExplorer";
import { useLaunchpadData } from "../hooks/useLaunchpadData";
import { useWallet } from "../context/WalletContext";
import { getChainById } from "../config/chains";
import { formatUsd } from "../components/Brand";

export function TokensPage() {
  const { tokens, anchors, loading, refresh } = useLaunchpadData();
  const { selectedChainId } = useWallet();
  const activeChain = getChainById(selectedChainId);

  const totalVolume24h = tokens.reduce((s, t) => s + t.volume24hUsd, 0);
  const totalTrades = tokens.reduce((s, t) => s + t.tradeCount, 0);

  return (
    <main className="w-full max-w-6xl mx-auto px-4 sm:px-6 pt-6 sm:pt-8 space-y-10">
      {/* Compact Montra Explore Header */}
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E6E7EC] pb-6">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            Ink Mainnet · Uniswap V4 Bonding Curve
          </div>
          <h1 className="font-serif text-3xl sm:text-4xl text-[#0B0D12] leading-tight">
            Explore Markets
          </h1>
          <p className="text-xs sm:text-sm text-[#525866]">
            {tokens.length} live {tokens.length === 1 ? "market" : "markets"} · 24h Vol{" "}
            <span className="font-mono font-semibold text-[#0B0D12]">{formatUsd(totalVolume24h)}</span> ·{" "}
            <span className="font-mono">{totalTrades}</span> trades across{" "}
            <span className="font-mono font-semibold text-[#0B0D12]">{anchors.length || 47}</span> verified Ink pairs.
          </p>
        </div>

        <Link
          to="/create"
          className="swiss-btn-primary inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-xs font-semibold self-start sm:self-end shrink-0"
        >
          Launch a token
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </section>

      <TokenExplorer
        tokens={tokens}
        anchors={anchors}
        loading={loading}
        onRefresh={refresh}
        title="Markets"
        explorerUrl={activeChain.blockExplorers.default.url}
        syncUrl
        showTrending
      />
    </main>
  );
}
