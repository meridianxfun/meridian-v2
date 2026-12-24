import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { formatUnits, parseUnits, zeroAddress, type Address } from "viem";
import { ArrowDownUp, CheckCircle2, ExternalLink, Loader2, Sparkles, RefreshCw } from "lucide-react";
import { useWallet } from "../context/WalletContext";
import { ANCHOR_TOKEN_ABI } from "../config/abis";
import {
  MERIDIAN_V4_ADDRESSES,
  MERIDIAN_V4_FACTORY_ABI,
  MERIDIAN_V4_HOOK_ABI,
} from "../config/v4";

interface V4PoolItem {
  token: Address;
  quoteToken: Address;
  quoteSymbol: string;
  quoteDecimals: number;
  poolId: `0x${string}`;
  name: string;
  symbol: string;
  baseFee: number;
  liveFee: number;
  swapCount: number;
  antiSnipe: boolean;
}

export function V4DirectSwapPanel({ initialV4Token }: { initialV4Token?: string | null }) {
  const {
    address: userAddress,
    isConnected,
    walletClient,
    publicClient,
    chainId,
    switchChain,
    setShowConnectModal,
  } = useWallet();

  const [pools, setPools] = useState<V4PoolItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedToken, setSelectedToken] = useState<Address | null>(
    initialV4Token && initialV4Token.startsWith("0x") ? (initialV4Token as Address) : null
  );
  const [direction, setDirection] = useState<"buy" | "sell">("buy"); // buy = ETH -> Token, sell = Token -> ETH
  const [amountIn, setAmountIn] = useState("0.01");
  const [ethBal, setEthBal] = useState<bigint>(0n);
  const [tokBal, setTokBal] = useState<bigint>(0n);
  const [swapping, setSwapping] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const loadPools = async () => {
    setLoading(true);
    try {
      const total = await publicClient.readContract({
        address: MERIDIAN_V4_ADDRESSES.factory,
        abi: MERIDIAN_V4_FACTORY_ABI,
        functionName: "totalLaunches",
      });
      const count = Number(total);
      const items: V4PoolItem[] = [];
      for (let i = count - 1; i >= Math.max(0, count - 25); i--) {
        const rec = await publicClient.readContract({
          address: MERIDIAN_V4_ADDRESSES.factory,
          abi: MERIDIAN_V4_FACTORY_ABI,
          functionName: "launches",
          args: [BigInt(i)],
        });
        const tokenAddr = rec[0] as Address;
        const quoteToken = rec[1] as Address;
        const poolId = rec[2] as `0x${string}`;
        const baseFee = Number(rec[4]);
        const antiSnipe = Boolean(rec[5]);

        const [name, symbol, quoteSymbol, quoteDecimals, liveFee, swapCount] = await Promise.all([
          publicClient
            .readContract({ address: tokenAddr, abi: ANCHOR_TOKEN_ABI, functionName: "name" })
            .catch(() => "V4 Token"),
          publicClient
            .readContract({ address: tokenAddr, abi: ANCHOR_TOKEN_ABI, functionName: "symbol" })
            .catch(() => "V4"),
          quoteToken === zeroAddress
            ? Promise.resolve("ETH")
            : publicClient
                .readContract({ address: quoteToken, abi: ANCHOR_TOKEN_ABI, functionName: "symbol" })
                .catch(() => "QUOTE"),
          quoteToken === zeroAddress
            ? Promise.resolve(18)
            : publicClient
                .readContract({ address: quoteToken, abi: ANCHOR_TOKEN_ABI, functionName: "decimals" })
                .catch(() => 18),
          publicClient
            .readContract({
              address: MERIDIAN_V4_ADDRESSES.hook,
              abi: MERIDIAN_V4_HOOK_ABI,
              functionName: "getCurrentFee",
              args: [poolId],
            })
            .catch(() => BigInt(baseFee)),
          publicClient
            .readContract({
              address: MERIDIAN_V4_ADDRESSES.hook,
              abi: MERIDIAN_V4_HOOK_ABI,
              functionName: "poolSwapCount",
              args: [poolId],
            })
            .catch(() => 0n),
        ]);

        items.push({
          token: tokenAddr,
          quoteToken,
          quoteSymbol: String(quoteSymbol),
          quoteDecimals: Number(quoteDecimals),
          poolId,
          name: String(name),
          symbol: String(symbol),
          baseFee,
          liveFee: Number(liveFee),
          swapCount: Number(swapCount),
          antiSnipe,
        });
      }
      setPools(items);
      if (items.length > 0 && !selectedToken) {
        setSelectedToken(items[0].token);
      }
    } catch {
      setPools([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPools();
  }, [publicClient]);

  const activePool = pools.find((p) => p.token.toLowerCase() === selectedToken?.toLowerCase()) ?? pools[0] ?? null;

  useEffect(() => {
    if (!userAddress) {
      setEthBal(0n);
      setTokBal(0n);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const [qBal, tBal] = await Promise.all([
          !activePool || activePool.quoteToken === zeroAddress
            ? publicClient.getBalance({ address: userAddress })
            : publicClient.readContract({
                address: activePool.quoteToken,
                abi: ANCHOR_TOKEN_ABI,
                functionName: "balanceOf",
                args: [userAddress],
              }),
          activePool
            ? publicClient.readContract({
                address: activePool.token,
                abi: ANCHOR_TOKEN_ABI,
                functionName: "balanceOf",
                args: [userAddress],
              })
            : Promise.resolve(0n),
        ]);
        if (!cancelled) {
          setEthBal(qBal as bigint);
          setTokBal(tBal as bigint);
        }
      } catch {}
    })();
    return () => {
      cancelled = true;
    };
  }, [userAddress, activePool?.token, txHash, publicClient]);

  const handleV4Swap = async () => {
    if (!isConnected || !walletClient || !userAddress) {
      setShowConnectModal(true);
      return;
    }
    if (!activePool) return;
    setErrMsg(null);
    setTxHash(null);
    setSwapping(true);
    try {
      if (chainId !== MERIDIAN_V4_ADDRESSES.chainId) {
        setStatusMsg("Switching wallet to Ink Mainnet (57073)...");
        await switchChain(MERIDIAN_V4_ADDRESSES.chainId);
      }

      const amtWei =
        direction === "buy"
          ? parseUnits(amountIn || "0", activePool.quoteDecimals)
          : parseUnits(amountIn || "0", 18);
      if (amtWei <= 0n) throw new Error("Enter a valid amount greater than 0.");

      const c0 = activePool.quoteToken.toLowerCase() < activePool.token.toLowerCase()
        ? activePool.quoteToken
        : activePool.token;
      const c1 = c0.toLowerCase() === activePool.quoteToken.toLowerCase()
        ? activePool.token
        : activePool.quoteToken;
      const tokenIn = direction === "buy" ? activePool.quoteToken : activePool.token;
      const zeroForOne = tokenIn.toLowerCase() === c0.toLowerCase();

      if (tokenIn !== zeroAddress) {
        const allowance = await publicClient.readContract({
          address: tokenIn,
          abi: ANCHOR_TOKEN_ABI,
          functionName: "allowance",
          args: [userAddress, MERIDIAN_V4_ADDRESSES.factory],
        });
        if ((allowance as bigint) < amtWei) {
          setStatusMsg(`Approving ${activePool.symbol} for MeridianV4Factory...`);
          const appHash = await walletClient.writeContract({
            address: tokenIn,
            abi: ANCHOR_TOKEN_ABI,
            functionName: "approve",
            args: [MERIDIAN_V4_ADDRESSES.factory, amtWei],
            chain: walletClient.chain,
            account: walletClient.account!,
          });
          await publicClient.waitForTransactionReceipt({ hash: appHash });
        }
      }

      setStatusMsg(
        direction === "buy"
          ? `Swapping ${amountIn} Native ETH → ${activePool.symbol} on Uniswap V4...`
          : `Swapping ${amountIn} ${activePool.symbol} → Native ETH on Uniswap V4...`
      );
      const hash = await walletClient.writeContract({
        address: MERIDIAN_V4_ADDRESSES.factory,
        abi: MERIDIAN_V4_FACTORY_ABI,
        functionName: "swapExactIn",
        args: [
          {
            currency0: c0,
            currency1: c1,
            fee: MERIDIAN_V4_ADDRESSES.dynamicFeeFlag,
            tickSpacing: MERIDIAN_V4_ADDRESSES.defaultTickSpacing,
            hooks: MERIDIAN_V4_ADDRESSES.hook,
          },
          zeroForOne,
          amtWei,
          0n,
        ],
        value: tokenIn === zeroAddress ? amtWei : 0n,
        chain: walletClient.chain,
        account: walletClient.account!,
      });
      await publicClient.waitForTransactionReceipt({ hash });
      setTxHash(hash);
      setStatusMsg("Uniswap V4 Native ETH swap confirmed!");
      await loadPools();
    } catch (e: any) {
      setErrMsg(e?.shortMessage || e?.message || "V4 swap failed");
      setStatusMsg(null);
    } finally {
      setSwapping(false);
    }
  };

  return (
    <section className="rounded-3xl bg-white border border-[#E2E4EA] p-5 sm:p-6 shadow-xs space-y-5">
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#ECEEF2]">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-[0.14em] text-[#059669]">
            <Sparkles className="w-3.5 h-3.5" /> Uniswap V4 · Native ETH (0x0)
          </div>
          <h2 className="font-serif text-2xl text-[#0B0D12] mt-0.5">MERIDIAN V4 Direct Swap</h2>
        </div>
        <button
          type="button"
          onClick={loadPools}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-mono border border-[#E2E4EA] hover:border-[#0B0D12] transition"
        >
          <RefreshCw className={`w-3 h-3 ${loading ? "animate-spin" : ""}`} /> Refresh
        </button>
      </div>

      {loading ? (
        <div className="py-10 text-center text-xs text-[#6B7280] flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#059669]" /> Loading live V4 pools from Ink Mainnet...
        </div>
      ) : pools.length === 0 ? (
        <div className="py-8 px-4 text-center border border-dashed border-[#D1D5DB] bg-[#FAFAFB] space-y-3">
          <p className="text-sm font-medium text-[#0B0D12]">
            No Uniswap V4 tokens launched on MeridianV4Factory yet.
          </p>
          <p className="text-xs text-[#525B6C] max-w-md mx-auto">
            Be the first to deploy a Native ETH (`0x0`) Uniswap V4 pool with single-sided LP &amp; dynamic anti-snipe hook on Ink Mainnet.
          </p>
          <Link
            to="/create"
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0B0D12] text-white text-xs font-mono uppercase tracking-[0.1em] hover:bg-[#059669] transition"
          >
            Launch First V4 Token →
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Pool Picker */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-mono uppercase tracking-[0.12em] text-[#525B6C]">
              Select Live V4 Pool ({pools.length})
            </label>
            <select
              value={activePool?.token ?? ""}
              onChange={(e) => setSelectedToken(e.target.value as Address)}
              className="w-full px-3.5 py-2.5 text-sm font-mono bg-[#FAFAFB] border border-[#E2E4EA] text-[#0B0D12]"
            >
              {pools.map((p) => (
                <option key={p.token} value={p.token}>
                  {p.symbol} / {p.quoteSymbol} — {p.name} (Live Fee: {(p.liveFee / 10000).toFixed(2)}% · Swaps: {p.swapCount})
                </option>
              ))}
            </select>
          </div>

          {/* Direction Toggle */}
          <div className="flex items-center justify-between gap-2 p-3 bg-[#FAFAFB] border border-[#E2E4EA]">
            <div className="text-xs font-mono text-[#0B0D12]">
              {direction === "buy"
                ? `${activePool?.quoteSymbol ?? "ETH"} → ${activePool?.symbol}`
                : `${activePool?.symbol} → ${activePool?.quoteSymbol ?? "ETH"}`}
            </div>
            <button
              type="button"
              onClick={() => setDirection((d) => (d === "buy" ? "sell" : "buy"))}
              className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-[#E2E4EA] hover:border-[#0B0D12] text-xs font-medium"
            >
              <ArrowDownUp className="w-3 h-3" /> Flip
            </button>
          </div>

          {/* Amount Input */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-[#525B6C]">
              <span>Amount ({direction === "buy" ? activePool?.quoteSymbol ?? "ETH" : activePool?.symbol})</span>
              <span className="font-mono">
                Bal:{" "}
                {direction === "buy"
                  ? `${Number(formatUnits(ethBal, activePool?.quoteDecimals ?? 18)).toFixed(5)} ${activePool?.quoteSymbol ?? "ETH"}`
                  : `${Number(formatUnits(tokBal, 18)).toFixed(2)} ${activePool?.symbol}`}
              </span>
            </div>
            <input
              type="number"
              min="0"
              step="any"
              value={amountIn}
              onChange={(e) => setAmountIn(e.target.value)}
              placeholder="0.01"
              className="w-full px-3.5 py-3 text-lg font-mono bg-white border border-[#E2E4EA] text-[#0B0D12]"
            />
          </div>

          {/* Live Hook Metadata */}
          {activePool && (
            <div className="grid grid-cols-2 gap-2 p-3 bg-[#F0FDF7] border border-[#059669]/25 text-xs">
              <div>
                <div className="text-[10px] font-mono uppercase text-[#525B6C]">Hook Dynamic Fee</div>
                <div className="font-mono font-bold text-[#059669]">
                  {(activePool.liveFee / 10000).toFixed(2)}%{" "}
                  <span className="text-[10px] font-normal text-[#525B6C]">
                    (base {(activePool.baseFee / 10000).toFixed(2)}%)
                  </span>
                </div>
              </div>
              <div>
                <div className="text-[10px] font-mono uppercase text-[#525B6C]">Router Path</div>
                <div className="font-mono font-semibold text-[#0B0D12]">PoolManager.unlock()</div>
              </div>
            </div>
          )}

          {statusMsg && (
            <div className="p-3 bg-[#F0FDF7] border border-[#059669]/30 text-xs text-[#065F46] flex items-center gap-2">
              {swapping ? <Loader2 className="w-4 h-4 animate-spin shrink-0" /> : <CheckCircle2 className="w-4 h-4 shrink-0" />}
              <span>{statusMsg}</span>
            </div>
          )}
          {errMsg && (
            <div className="p-3 bg-red-50 border border-red-200 text-xs text-red-700">{errMsg}</div>
          )}
          {txHash && (
            <a
              href={`https://explorer.inkonchain.com/tx/${txHash}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs font-mono text-[#059669] hover:underline"
            >
              View on Ink Explorer ({txHash.slice(0, 10)}…) <ExternalLink className="w-3 h-3" />
            </a>
          )}

          <button
            type="button"
            disabled={swapping}
            onClick={handleV4Swap}
            className="w-full py-3.5 bg-[#0B0D12] hover:bg-[#059669] text-white text-xs font-mono uppercase tracking-[0.14em] transition disabled:opacity-50"
          >
            {!isConnected
              ? "Connect Wallet to Swap V4"
              : swapping
              ? "Executing V4 Swap..."
              : direction === "buy"
              ? `Buy ${activePool?.symbol} with ${activePool?.quoteSymbol ?? "ETH"}`
              : `Sell ${activePool?.symbol} for ${activePool?.quoteSymbol ?? "ETH"}`}
          </button>
        </div>
      )}
    </section>
  );
}
