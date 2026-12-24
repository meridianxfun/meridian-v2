import { useCallback, useEffect, useState } from "react";
import {
  Flame,
  Zap,
  RefreshCw,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Coins,
  Bot,
  Send,
} from "lucide-react";
import { formatEther, parseEther, type Address } from "viem";
import { useWallet } from "../context/WalletContext";
import { useLanguage } from "../context/LanguageContext";
import { formatCompact, shortAddr } from "./Brand";

export const BUYBACK_ENGINE_ADDR: Address =
  "0x0Aaf8e4D6748D168995EbC7664470251A6F22769";

const BUYBACK_ENGINE_ABI = [
  {
    type: "function",
    name: "pendingBalance",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "canExecute",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    type: "function",
    name: "minTriggerWei",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "keeperBountyBps",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint16" }],
  },
  {
    type: "function",
    name: "wethStakerShareBps",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint16" }],
  },
  {
    type: "function",
    name: "mrdnBurnShareBps",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint16" }],
  },
  {
    type: "function",
    name: "totalEthProcessed",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "totalWethToStakers",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "totalMrdnBought",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "totalMrdnBurned",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "totalMrdnToStakers",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "executionCount",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "depositFees",
    stateMutability: "payable",
    inputs: [],
    outputs: [],
  },
  {
    type: "function",
    name: "executeBuyback",
    stateMutability: "nonpayable",
    inputs: [{ name: "minMrdnOut", type: "uint256" }],
    outputs: [
      { name: "mrdnBought", type: "uint256" },
      { name: "mrdnBurned", type: "uint256" },
      { name: "mrdnToStakers", type: "uint256" },
      { name: "wethToStakers", type: "uint256" },
    ],
  },
] as const;

export function AutonomousBuybackPanel() {
  const { t } = useLanguage();
  const {
    address,
    isConnected,
    chainId,
    publicClient,
    walletClient,
    switchChain,
    setShowConnectModal,
  } = useWallet();

  const [pendingEth, setPendingEth] = useState(0);
  const [minTriggerEth, setMinTriggerEth] = useState(0.0005);
  const [canExec, setCanExec] = useState(false);
  const [keeperBps, setKeeperBps] = useState(100);
  const [wethStakerBps, setWethStakerBps] = useState(2000);
  const [mrdnBurnBps, setMrdnBurnBps] = useState(5000);
  const [totalEth, setTotalEth] = useState(0);
  const [totalMrdnBurned, setTotalMrdnBurned] = useState(0);
  const [totalMrdnStakers, setTotalMrdnStakers] = useState(0);
  const [execCount, setExecCount] = useState(0);
  const [loading, setLoading] = useState(true);

  const [fundAmount, setFundAmount] = useState("0.001");
  const [busy, setBusy] = useState<"fund" | "exec" | null>(null);
  const [status, setStatus] = useState<{ kind: "ok" | "err"; text: string; tx?: string } | null>(null);

  const loadTelemetry = useCallback(async () => {
    if (!publicClient) return;
    setLoading(true);
    try {
      const [
        pBal,
        minTrig,
        ready,
        kBps,
        wBps,
        bBps,
        tEth,
        tBurn,
        tStak,
        eCnt,
      ] = await Promise.all([
        publicClient.readContract({ address: BUYBACK_ENGINE_ADDR, abi: BUYBACK_ENGINE_ABI, functionName: "pendingBalance" }),
        publicClient.readContract({ address: BUYBACK_ENGINE_ADDR, abi: BUYBACK_ENGINE_ABI, functionName: "minTriggerWei" }),
        publicClient.readContract({ address: BUYBACK_ENGINE_ADDR, abi: BUYBACK_ENGINE_ABI, functionName: "canExecute" }),
        publicClient.readContract({ address: BUYBACK_ENGINE_ADDR, abi: BUYBACK_ENGINE_ABI, functionName: "keeperBountyBps" }),
        publicClient.readContract({ address: BUYBACK_ENGINE_ADDR, abi: BUYBACK_ENGINE_ABI, functionName: "wethStakerShareBps" }),
        publicClient.readContract({ address: BUYBACK_ENGINE_ADDR, abi: BUYBACK_ENGINE_ABI, functionName: "mrdnBurnShareBps" }),
        publicClient.readContract({ address: BUYBACK_ENGINE_ADDR, abi: BUYBACK_ENGINE_ABI, functionName: "totalEthProcessed" }),
        publicClient.readContract({ address: BUYBACK_ENGINE_ADDR, abi: BUYBACK_ENGINE_ABI, functionName: "totalMrdnBurned" }),
        publicClient.readContract({ address: BUYBACK_ENGINE_ADDR, abi: BUYBACK_ENGINE_ABI, functionName: "totalMrdnToStakers" }),
        publicClient.readContract({ address: BUYBACK_ENGINE_ADDR, abi: BUYBACK_ENGINE_ABI, functionName: "executionCount" }),
      ]);
      setPendingEth(Number(formatEther(pBal)));
      setMinTriggerEth(Number(formatEther(minTrig)));
      setCanExec(Boolean(ready));
      setKeeperBps(Number(kBps));
      setWethStakerBps(Number(wBps));
      setMrdnBurnBps(Number(bBps));
      setTotalEth(Number(formatEther(tEth)));
      setTotalMrdnBurned(Number(formatEther(tBurn)));
      setTotalMrdnStakers(Number(formatEther(tStak)));
      setExecCount(Number(eCnt));
    } catch {
      // ignore transient RPC errors
    } finally {
      setLoading(false);
    }
  }, [publicClient]);

  useEffect(() => {
    loadTelemetry();
  }, [loadTelemetry]);

  const ensureInk = async () => {
    if (!isConnected || !address || !walletClient) {
      setShowConnectModal(true);
      return false;
    }
    if (chainId !== 57073) {
      await switchChain(57073);
      return false;
    }
    return true;
  };

  const handleFund = async () => {
    setStatus(null);
    if (!(await ensureInk())) return;
    if (!walletClient || !publicClient) return;
    const normalizedAmt = fundAmount.trim().replace(",", ".");
    const val = Number(normalizedAmt);
    if (!Number.isFinite(val) || val <= 0) {
      setStatus({ kind: "err", text: "Enter a valid ETH amount." });
      return;
    }
    setBusy("fund");
    try {
      const hash = await walletClient.writeContract({
        address: BUYBACK_ENGINE_ADDR,
        abi: BUYBACK_ENGINE_ABI,
        functionName: "depositFees",
        value: parseEther(normalizedAmt),
        account: address!,
        chain: undefined,
      });
      await publicClient.waitForTransactionReceipt({ hash });
      setStatus({
        kind: "ok",
        text: `Funded ${normalizedAmt} ETH — triggering Autonomous Keeper now…`,
        tx: hash,
      });
      // Auto-ping 24/7 Cloudflare Keeper Worker so buyback executes in ~2s without waiting for the 1m cron tick
      try {
        const kRes = await fetch("https://meridian-buyback-keeper.quivertrade1.workers.dev/trigger", {
          method: "POST",
        });
        const kJson = await kRes.json().catch(() => null);
        if (kJson?.action === "executed_buyback" && kJson?.txHash) {
          setStatus({
            kind: "ok",
            text: `Funded ${normalizedAmt} ETH & auto-executed Buyback & Burn via Keeper!`,
            tx: kJson.txHash,
          });
        }
      } catch {}
      await loadTelemetry();
    } catch (e: any) {
      setStatus({ kind: "err", text: e?.shortMessage || e?.message || "Funding failed." });
    } finally {
      setBusy(null);
    }
  };

  const handleExecute = async () => {
    setStatus(null);
    if (!(await ensureInk())) return;
    if (!walletClient || !publicClient) return;
    setBusy("exec");
    try {
      const hash = await walletClient.writeContract({
        address: BUYBACK_ENGINE_ADDR,
        abi: BUYBACK_ENGINE_ABI,
        functionName: "executeBuyback",
        args: [0n],
        account: address!,
        chain: undefined,
      });
      await publicClient.waitForTransactionReceipt({ hash });
      setStatus({
        kind: "ok",
        text: "Autonomous Buyback & Burn executed! $MRDN bought, burned to 0x…dEaD & streamed to stakers (+1% keeper bounty paid).",
        tx: hash,
      });
      await loadTelemetry();
    } catch (e: any) {
      setStatus({ kind: "err", text: e?.shortMessage || e?.message || "Execution reverted." });
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="bg-white rounded-3xl border border-[#E5E7EB] p-5 sm:p-6 shadow-2xs space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#F0F1F4]">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-mono font-semibold text-emerald-800">
            <Bot className="w-3.5 h-3.5" />
            {t("AUTONOMOUS BUYBACK & BURN ENGINE · LIVE ON INK", "自动回购与销毁引擎 · INK 主网实时运行")}
          </div>
          <h2 className="font-serif text-2xl sm:text-3xl text-[#0B0D12]">
            {t("Permissionless On-Chain Fee Router", "无许可链上自动回购销毁引擎")}
          </h2>
          <p className="text-xs text-[#525866] max-w-2xl leading-relaxed">
            {t(
              `Zero manual sweeps. Every cycle automatically pays ${(keeperBps / 100).toFixed(1)}% keeper bounty, streams ${(wethStakerBps / 100).toFixed(0)}% WETH directly to $MRDN stakers, market-buys $MRDN with the remaining ${((10000 - wethStakerBps) / 100).toFixed(0)}%, permanently burns ${(mrdnBurnBps / 100).toFixed(0)}% to 0x…dEaD, and streams ${((10000 - mrdnBurnBps) / 100).toFixed(0)}% $MRDN to stakers.`,
              `无需人工归集。每轮自动支付 ${(keeperBps / 100).toFixed(1)}% Keeper 激励，${(wethStakerBps / 100).toFixed(0)}% WETH 直接流向 $MRDN 质押者，其余市价回购 $MRDN 后 ${(mrdnBurnBps / 100).toFixed(0)}% 永久销毁至 0x…dEaD，${((10000 - mrdnBurnBps) / 100).toFixed(0)}% 分配给质押者。`
            )}
          </p>
        </div>

        <div className="flex items-center gap-2 self-start shrink-0">
          <a
            href={`https://explorer.inkonchain.com/address/${BUYBACK_ENGINE_ADDR}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F8F9FA] border border-[#E2E4EA] text-xs font-mono text-[#525866] hover:text-[#0B0D12]"
          >
            {shortAddr(BUYBACK_ENGINE_ADDR)}
            <ExternalLink className="w-3 h-3" />
          </a>
          <button
            type="button"
            onClick={loadTelemetry}
            className="p-2 rounded-xl bg-[#F8F9FA] border border-[#E2E4EA] text-[#525866] hover:text-[#0B0D12]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* 4 Live On-Chain Telemetry Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-2xl bg-[#F8F9FA] border border-[#ECEEF2] p-3.5">
          <div className="text-[10px] font-mono uppercase tracking-wider text-[#6B7280]">
            {t("Pending Fee Queue", "待执行手续费队列")}
          </div>
          <div className="mt-1 text-lg font-bold font-mono text-[#0B0D12] tabular-nums">
            {pendingEth.toFixed(5)} ETH
          </div>
          <div className="text-[10px] font-mono text-[#6B7280]">
            Min trigger: {minTriggerEth} ETH
          </div>
        </div>

        <div className="rounded-2xl bg-[#F8F9FA] border border-[#ECEEF2] p-3.5">
          <div className="text-[10px] font-mono uppercase tracking-wider text-[#6B7280]">
            {t("Engine $MRDN Burned", "引擎累计销毁 $MRDN")}
          </div>
          <div className="mt-1 text-lg font-bold font-mono text-emerald-700 tabular-nums">
            {formatCompact(totalMrdnBurned)} MRDN
          </div>
          <div className="text-[10px] font-mono text-[#6B7280]">
            Sent to 0x…dEaD
          </div>
        </div>

        <div className="rounded-2xl bg-[#F8F9FA] border border-[#ECEEF2] p-3.5">
          <div className="text-[10px] font-mono uppercase tracking-wider text-[#6B7280]">
            {t("Streamed to Stakers", "累计流向质押者")}
          </div>
          <div className="mt-1 text-lg font-bold font-mono text-[#0B0D12] tabular-nums">
            {formatCompact(totalMrdnStakers)} MRDN
          </div>
          <div className="text-[10px] font-mono text-[#6B7280]">
            Via MeridianStaking
          </div>
        </div>

        <div className="rounded-2xl bg-[#F8F9FA] border border-[#ECEEF2] p-3.5">
          <div className="text-[10px] font-mono uppercase tracking-wider text-[#6B7280]">
            {t("Autonomous Cycles", "自动执行轮次")}
          </div>
          <div className="mt-1 text-lg font-bold font-mono text-[#0B0D12] tabular-nums">
            {execCount}
          </div>
          <div className="text-[10px] font-mono text-[#6B7280]">
            {totalEth.toFixed(4)} ETH processed
          </div>
        </div>
      </div>

      {/* Action Bar: Permissionless Execute + Fund Engine */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
        <div className="md:col-span-7 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <button
            type="button"
            disabled={busy !== null || !canExec}
            onClick={handleExecute}
            className={`flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-xs font-mono font-bold uppercase tracking-wider transition ${
              canExec
                ? "bg-[#0B0D12] text-white hover:bg-[#1F2430]"
                : "bg-[#F3F4F6] text-[#9CA3AF] cursor-not-allowed"
            }`}
          >
            {busy === "exec" ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Zap className="w-4 h-4 text-emerald-400" />
            )}
            {canExec
              ? t("Execute Buyback & Burn (+1% Bounty)", "执行回购销毁 (+1% Keeper 激励)")
              : t(`Queue below ${minTriggerEth} ETH trigger`, `队列未达 ${minTriggerEth} ETH 触发阈值`)}
          </button>
        </div>

        <div className="md:col-span-5 flex items-center gap-2">
          <div className="relative flex-1">
            <Coins className="w-3.5 h-3.5 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="number"
              step="0.0005"
              min="0.0001"
              value={fundAmount}
              onChange={(e) => setFundAmount(e.target.value)}
              className="w-full pl-8 pr-12 py-2.5 rounded-xl bg-[#F8F9FA] border border-[#E2E4EA] text-xs font-mono font-semibold text-[#0B0D12] focus:outline-none focus:border-[#0B0D12]"
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-mono text-[#6B7280]">
              ETH
            </span>
          </div>
          <button
            type="button"
            disabled={busy !== null}
            onClick={handleFund}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 hover:bg-emerald-100 text-xs font-semibold shrink-0 transition"
          >
            {busy === "fund" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            {t("Fund Queue", "注入手续费")}
          </button>
        </div>
      </div>

      {status && (
        <div
          className={`p-3 rounded-xl text-xs border flex items-start justify-between gap-2 ${
            status.kind === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          <div className="flex items-start gap-2">
            {status.kind === "ok" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span>{status.text}</span>
          </div>
          {status.tx && (
            <a
              href={`https://explorer.inkonchain.com/tx/${status.tx}`}
              target="_blank"
              rel="noreferrer"
              className="font-mono font-semibold underline shrink-0"
            >
              Tx ↗
            </a>
          )}
        </div>
      )}

      {/* Visual Flow Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1 text-xs">
        <div className="rounded-xl bg-[#F9FAFB] border border-[#ECEEF2] p-3 flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-emerald-500/15 text-emerald-700 flex items-center justify-center font-mono font-bold shrink-0">
            1
          </div>
          <div className="text-[11px] text-[#525866]">
            <b className="text-[#0B0D12]">Protocol Fees → Engine</b>: ETH/WETH accumulates automatically on Ink.
          </div>
        </div>
        <div className="rounded-xl bg-[#F9FAFB] border border-[#ECEEF2] p-3 flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-emerald-500/15 text-emerald-700 flex items-center justify-center font-mono font-bold shrink-0">
            2
          </div>
          <div className="text-[11px] text-[#525866]">
            <b className="text-[#0B0D12]">Market-Buy $MRDN</b>: Permissionless keeper earns 1% bounty; 20% WETH streams to stakers.
          </div>
        </div>
        <div className="rounded-xl bg-[#F9FAFB] border border-[#ECEEF2] p-3 flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-emerald-500/15 text-emerald-700 flex items-center justify-center font-mono font-bold shrink-0">
            <Flame className="w-3.5 h-3.5" />
          </div>
          <div className="text-[11px] text-[#525866]">
            <b className="text-[#0B0D12]">50% Burn + 50% Stakers</b>: Permanent 0x…dEaD burn + instant pro-rata $MRDN yield.
          </div>
        </div>
      </div>
    </section>
  );
}
