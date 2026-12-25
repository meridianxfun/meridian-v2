import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { formatUnits, type Address } from "viem";
import {
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  Flame,
  Loader2,
  RefreshCw,
  Zap,
} from "lucide-react";
import { useLaunchpadData, useDeployment } from "../hooks/useLaunchpadData";
import { useWallet } from "../context/WalletContext";
import { DEEP_FACTORY_ABI } from "../config/abis";
import { formatUsd } from "../components/Brand";
import { InkAddress } from "../components/InkAddress";
import { AutonomousBuybackPanel } from "../components/AutonomousBuybackPanel";

const MRDN_ADDRESS = "0xe7d95AF2A587407fCEfc732c8755c3A693bf37E6";
const DEAD_ADDRESS = "0x000000000000000000000000000000000000dEaD";

interface DeadTransfer {
  txHash: string;
  from: string;
  amount: number;
  timestamp: string;
}

function fmtCompact(n: number) {
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return n.toFixed(0);
}

export function BurnPage() {
  const { tokens, refresh } = useLaunchpadData();
  const { deployment } = useDeployment();
  const {
    address,
    isConnected,
    publicClient,
    walletClient,
    chainId,
    selectedChainId,
    switchChain,
    setShowConnectModal,
  } = useWallet();

  const [deadTxs, setDeadTxs] = useState<DeadTransfer[]>([]);
  const [loadingTxs, setLoadingTxs] = useState(true);
  const [burningAddr, setBurningAddr] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const mrdn = tokens.find((t) => t.address.toLowerCase() === MRDN_ADDRESS.toLowerCase());
  const mrdnSupply = mrdn?.totalSupply || 1_000_000_000;
  const mrdnBurned = mrdn?.totalTokensBurned || 0;
  const mrdnCirc = Math.max(0, mrdnSupply - mrdnBurned);
  const mrdnBurnPct = mrdnSupply > 0 ? (mrdnBurned / mrdnSupply) * 100 : 0;
  const mrdnBurnUsd = mrdnBurned * (mrdn?.priceUsd || 0);

  const totalBurnedAll = tokens.reduce((s, t) => s + t.totalTokensBurned, 0);
  const totalBurnedUsdAll = tokens.reduce((s, t) => s + t.totalTokensBurned * t.priceUsd, 0);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await fetch(
          `https://explorer.inkonchain.com/api/v2/addresses/${DEAD_ADDRESS}/token-transfers?type=ERC-20&token=${MRDN_ADDRESS}`
        );
        if (!res.ok) return;
        const json = await res.json();
        const items: DeadTransfer[] = (json?.items || []).slice(0, 15).map((it: any) => ({
          txHash: it.transaction_hash || it.tx_hash || "",
          from: it.from?.hash || "",
          amount: Number(formatUnits(BigInt(it.total?.value || "0"), Number(it.total?.decimals || 18))),
          timestamp: it.timestamp || "",
        }));
        if (alive) setDeadTxs(items);
      } catch {
      } finally {
        if (alive) setLoadingTxs(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const triggerBurn = async (tokenAddr: Address, symbol: string) => {
    setErrMsg(null);
    setToast(null);
    if (!isConnected || !address) {
      setShowConnectModal(true);
      return;
    }
    if (!deployment?.deepFactory) return;
    setBurningAddr(tokenAddr);
    try {
      if (chainId !== selectedChainId) await switchChain(selectedChainId);
      if (!walletClient) throw new Error("Wallet client not ready");
      const hash = await walletClient.writeContract({
        address: deployment.deepFactory,
        abi: DEEP_FACTORY_ABI,
        functionName: "collectFees",
        args: [tokenAddr],
        account: address,
        chain: walletClient.chain,
      });
      await publicClient.waitForTransactionReceipt({ hash });
      setToast(`Triggered on-chain LP fee burn for $${symbol}!`);
      await refresh();
    } catch (e: any) {
      setErrMsg(e?.shortMessage || e?.message || `No pending fees to burn on $${symbol} yet.`);
    } finally {
      setBurningAddr(null);
    }
  };

  const sortedTokens = [...tokens].sort((a, b) => b.totalTokensBurned - a.totalTokensBurned);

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
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-orange-50 border border-orange-200 text-[11px] font-semibold text-orange-700">
              <Flame className="w-3.5 h-3.5 text-orange-500" />
              VERIFIED ON-CHAIN SUPPLY TRACKER · 0x0000…dEaD
            </div>
            <h1 className="font-serif text-4xl sm:text-5xl tracking-tight text-[#0B0D12]">
              Buyback &amp; <em className="italic text-orange-600">Burn</em>
            </h1>
            <p className="text-sm text-[#525866] leading-relaxed">
              Every MERIDIAN Uniswap V4 pool permanently burns sell-side LP fees straight to{" "}
              <span className="font-mono text-[#0B0D12]">0x0000…dEaD</span> — anyone can trigger
              live fee burns on-chain below.
            </p>
          </div>

          <a
            href={`https://explorer.inkonchain.com/token/${MRDN_ADDRESS}?tab=holders`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white border border-[#E2E4EA] text-xs font-semibold text-[#0B0D12] hover:border-[#0B0D12]/30 transition self-start md:self-auto"
          >
            Verify 0x…dEaD on Ink Explorer
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>

      {/* Autonomous Buyback & Burn Engine (Live on Ink Mainnet) */}
      <AutonomousBuybackPanel />

      {/* $MRDN Live Supply Countdown Hero Card */}
      <section className="rounded-3xl bg-[#0B0D12] text-white p-6 sm:p-8 space-y-6 relative overflow-hidden">
        <div className="pointer-events-none absolute -right-16 -top-16 w-72 h-72 rounded-full bg-orange-500/20 blur-3xl" />

        <div className="relative z-10 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <div className="text-xs font-mono uppercase tracking-widest text-orange-400">
              $MRDN Permanently Burned
            </div>
            <div className="mt-2 text-4xl sm:text-6xl font-bold font-mono tracking-tight">
              {mrdnBurned.toLocaleString("en-US", { maximumFractionDigits: 0 })}
              <span className="text-xl sm:text-2xl text-white/60 ml-2">$MRDN</span>
            </div>
            <div className="mt-1.5 text-xs font-mono text-white/70">
              {mrdnBurnPct.toFixed(2)}% of 1,000,000,000 initial supply · Value{" "}
              {formatUsd(mrdnBurnUsd)}
            </div>
          </div>

          <button
            type="button"
            disabled={burningAddr === MRDN_ADDRESS}
            onClick={() => triggerBurn(MRDN_ADDRESS as Address, "MRDN")}
            className="inline-flex items-center gap-2 px-5 py-3 rounded-full bg-orange-500 hover:bg-orange-400 text-[#0B0D12] text-xs font-bold transition self-start sm:self-end disabled:opacity-50"
          >
            {burningAddr === MRDN_ADDRESS ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Zap className="w-4 h-4" />
            )}
            Trigger $MRDN Burn Now
          </button>
        </div>

        {/* Burn Progress Bar */}
        <div className="relative z-10 space-y-2">
          <div className="h-3 w-full rounded-full bg-white/10 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-orange-500 to-amber-400 transition-all duration-700"
              style={{ width: `${Math.min(100, Math.max(2, mrdnBurnPct))}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[11px] font-mono text-white/60">
            <span>Burned: {fmtCompact(mrdnBurned)} ({mrdnBurnPct.toFixed(2)}%)</span>
            <span>Remaining Circulating: {fmtCompact(mrdnCirc)}</span>
          </div>
        </div>

        <div className="relative z-10 grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2 border-t border-white/10">
          <div>
            <div className="text-[11px] text-white/55">Ecosystem Burned</div>
            <div className="mt-0.5 text-lg font-bold font-mono text-orange-400">
              {fmtCompact(totalBurnedAll)}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-white/55">Burned USD Value</div>
            <div className="mt-0.5 text-lg font-bold font-mono">{formatUsd(totalBurnedUsdAll)}</div>
          </div>
          <div>
            <div className="text-[11px] text-white/55">Active Burn Pools</div>
            <div className="mt-0.5 text-lg font-bold font-mono">{tokens.length}</div>
          </div>
          <div>
            <div className="text-[11px] text-white/55">Burn Address</div>
            <div className="mt-0.5 text-sm font-mono text-white/85">0x0000…dEaD</div>
          </div>
        </div>
      </section>

      {toast && (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toast}</span>
        </div>
      )}
      {errMsg && (
        <div className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-xs text-red-700">
          {errMsg}
        </div>
      )}

      {/* Two-column: All Pools Trigger Burn + Recent $MRDN Burn Txs */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 rounded-3xl bg-white border border-[#E6E7EC] overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E6E7EC] flex items-center justify-between">
            <div>
              <h2 className="font-serif text-xl text-[#0B0D12]">Public Burn Trigger</h2>
              <p className="text-xs text-[#6B7280]">
                Click Trigger Burn on any pool to sweep &amp; burn LP fees on-chain
              </p>
            </div>
            <button
              type="button"
              onClick={() => refresh()}
              className="p-2 rounded-full hover:bg-[#F3F4F6] text-[#6B7280] transition"
              title="Refresh"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>

          <div className="divide-y divide-[#F0F1F4]">
            {sortedTokens.map((t) => {
              const pct = t.totalSupply > 0 ? (t.totalTokensBurned / t.totalSupply) * 100 : 0;
              return (
                <div
                  key={t.address}
                  className="px-6 py-3.5 flex items-center justify-between gap-3 hover:bg-[#FAFAF8] transition"
                >
                  <div className="min-w-0">
                    <Link
                      to={`/tokens/${t.address}`}
                      className="font-semibold text-sm text-[#0B0D12] hover:text-emerald-700 transition"
                    >
                      ${t.symbol}
                    </Link>
                    <div className="text-[11px] font-mono text-[#6B7280]">
                      Burned: {fmtCompact(t.totalTokensBurned)} ({pct.toFixed(2)}%) ·{" "}
                      {formatUsd(t.totalTokensBurned * t.priceUsd)}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={burningAddr === t.address}
                    onClick={() => triggerBurn(t.address, t.symbol)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-orange-50 hover:bg-orange-100 border border-orange-200 text-[11px] font-semibold text-orange-700 transition shrink-0 disabled:opacity-50"
                  >
                    {burningAddr === t.address ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Flame className="w-3 h-3" />
                    )}
                    Trigger Burn
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-5 rounded-3xl bg-white border border-[#E6E7EC] overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E6E7EC]">
            <h2 className="font-serif text-xl text-[#0B0D12]">Recent $MRDN Burns</h2>
            <p className="text-xs text-[#6B7280]">Live transfers to 0x0000…dEaD on Ink Mainnet</p>
          </div>

          <div className="divide-y divide-[#F0F1F4]">
            {loadingTxs ? (
              <div className="p-8 text-center text-xs text-[#6B7280]">Loading on-chain burns…</div>
            ) : deadTxs.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#6B7280]">No burn transactions indexed yet.</div>
            ) : (
              deadTxs.map((tx) => (
                <a
                  key={tx.txHash}
                  href={`https://explorer.inkonchain.com/tx/${tx.txHash}`}
                  target="_blank"
                  rel="noreferrer"
                  className="px-6 py-3.5 flex items-center justify-between gap-3 hover:bg-[#FAFAF8] transition"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-mono font-semibold text-orange-600">
                      +{fmtCompact(tx.amount)} $MRDN
                    </div>
                    <div className="text-[11px] font-mono text-[#6B7280] truncate">
                      from <InkAddress address={tx.from} />
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-[11px] font-mono text-[#6B7280]">
                      {tx.timestamp ? new Date(tx.timestamp).toLocaleDateString() : "Ink"}
                    </div>
                    <span className="inline-flex items-center gap-0.5 text-[10px] text-[#0B0D12]">
                      tx <ExternalLink className="w-2.5 h-2.5" />
                    </span>
                  </div>
                </a>
              ))
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
