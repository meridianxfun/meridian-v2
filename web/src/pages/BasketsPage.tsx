import React, { useEffect, useState } from "react";
import { encodePacked, formatEther, parseEther, type Address } from "viem";
import { CheckCircle2, ExternalLink, Layers, Loader2, Sparkles, TrendingUp } from "lucide-react";
import { useWallet } from "../context/WalletContext";
import { StockBadge } from "../components/Brand";
import { UNISWAP_V3_QUOTER_ABI } from "../config/abis";

const BASKET_ROUTER_ADDR: Address = "0xEd98d8adD328Cd311E605C64fFc0f85546A90771";
const WETH_ADDR: Address = "0x4200000000000000000000000000000000000006";
const USDC_ADDR: Address = "0x2D270e6886d130D724215A266106e6832161EAEd";
const QUOTER_ADDR: Address = "0x96b572D2d880cf2Fa2563651BD23ADE6f5516652";

const BASKET_ABI = [
  {
    type: "function",
    name: "buyBasketWithETH",
    stateMutability: "payable",
    inputs: [
      {
        name: "legs",
        type: "tuple[]",
        components: [
          { name: "path", type: "bytes" },
          { name: "weightBps", type: "uint16" },
          { name: "minAmountOut", type: "uint256" },
        ],
      },
      { name: "recipient", type: "address" },
      { name: "basketId", type: "string" },
    ],
    outputs: [{ name: "amountsOut", type: "uint256[]" }],
  },
] as const;

interface BasketAsset {
  symbol: string;
  xSymbol: string;
  name: string;
  address: Address;
  weightBps: number;
  priceUsd: number;
}

interface CuratedBasket {
  id: string;
  name: string;
  tag: string;
  description: string;
  assets: BasketAsset[];
}

const CURATED_BASKETS: CuratedBasket[] = [
  {
    id: "ai-xstock-basket",
    name: "AI xStock Basket",
    tag: "Flagship AI",
    description:
      "One-click exposure to leading AI compute, frontier models, and enterprise intelligence on Ink Mainnet.",
    assets: [
      { symbol: "NVDA", xSymbol: "wNVDAx", name: "NVIDIA", address: "0xa8ddb5Cd96b5222AFe198316E9A57CAA642850D5", weightBps: 4000, priceUsd: 136.57 },
      { symbol: "ANT", xSymbol: "wANTx", name: "Anthropic", address: "0xabec6AeAb037b77c09a2a99264F9C81a35B02649", weightBps: 3000, priceUsd: 137.43 },
      { symbol: "PLTR", xSymbol: "wPLTRx", name: "Palantir", address: "0x4A2df09536F62341C9f946427D16414C04e21342", weightBps: 3000, priceUsd: 193.28 },
    ],
  },
  {
    id: "index-core-basket",
    name: "US Index Core Basket",
    tag: "Broad Market",
    description:
      "Balanced 50/50 allocation across tokenized S&P 500 and Nasdaq-100 ETFs settled atomically on Ink.",
    assets: [
      { symbol: "SPY", xSymbol: "wSPYx", name: "S&P 500 ETF", address: "0xE7E553Cd128F0011777323A0b44a7b96EA1CB540", weightBps: 5000, priceUsd: 706.0 },
      { symbol: "QQQ", xSymbol: "wQQQx", name: "Nasdaq-100 ETF", address: "0x4C1AE29c159838fC1b224636E28E086EB69101f7", weightBps: 5000, priceUsd: 647.0 },
    ],
  },
  {
    id: "frontier-tech-basket",
    name: "Frontier Tech Basket",
    tag: "High Conviction",
    description:
      "Single-transaction allocation across consumer hardware, autonomous EVs, and orbital infrastructure.",
    assets: [
      { symbol: "AAPL", xSymbol: "wAAPLx", name: "Apple", address: "0x943BF64D566c32A2Bcd41AC92FB63C111cC9De8f", weightBps: 3500, priceUsd: 329.82 },
      { symbol: "TSLA", xSymbol: "wTSLAx", name: "Tesla", address: "0xc3FdBe3A68EE5dE461D30415a8165cf9Aefe1171", weightBps: 3500, priceUsd: 375.74 },
      { symbol: "SPCX", xSymbol: "wSPCXx", name: "SpaceX", address: "0x8e2eeD8b8B5E13Ea7BF38e50d7821d2C57309072", weightBps: 3000, priceUsd: 151.18 },
    ],
  },
  {
    id: "digital-culture-basket",
    name: "Crypto-Equity & Culture Basket",
    tag: "Momentum",
    description:
      "Bitcoin-treasury equities and internet platforms bundled into one atomic on-chain swap.",
    assets: [
      { symbol: "MSTR", xSymbol: "wMSTRx", name: "Strategy", address: "0x30987adF0B11dc698438a99BA04ec3a1AB2c7EaB", weightBps: 4000, priceUsd: 58.38 },
      { symbol: "RDDT", xSymbol: "wRDDTx", name: "Reddit", address: "0x9ED51B856159c7CF26c1ecE673aBD248F21Bcc9E", weightBps: 3000, priceUsd: 128.6 },
      { symbol: "NFLX", xSymbol: "wNFLXx", name: "Netflix", address: "0x7d87fD6A379714194a797c0bBB8B40c30D250856", weightBps: 3000, priceUsd: 607.7 },
    ],
  },
];

const FEE_TIERS = [3000, 10000, 500, 100] as const;

export function BasketsPage() {
  const {
    address: userAddress,
    isConnected,
    walletClient,
    publicClient,
    chainId,
    switchChain,
    setShowConnectModal,
  } = useWallet();

  const [selectedId, setSelectedId] = useState(CURATED_BASKETS[0].id);
  const [ethAmount, setEthAmount] = useState("0.05");
  const [ethBal, setEthBal] = useState<bigint>(0n);
  const [buying, setBuying] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<string | null>(null);

  const activeBasket = CURATED_BASKETS.find((b) => b.id === selectedId) ?? CURATED_BASKETS[0];

  useEffect(() => {
    if (!userAddress) {
      setEthBal(0n);
      return;
    }
    let cancelled = false;
    publicClient
      .getBalance({ address: userAddress })
      .then((b) => {
        if (!cancelled) setEthBal(b);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [userAddress, txHash, publicClient]);

  const findBestPath = async (tokenOut: Address, amountInWei: bigint): Promise<`0x${string}`> => {
    let bestPath: `0x${string}` | null = null;
    let bestOut = 0n;

    // 1) Try direct WETH -> tokenOut across fee tiers
    for (const fee of FEE_TIERS) {
      try {
        const res = await publicClient.simulateContract({
          address: QUOTER_ADDR,
          abi: UNISWAP_V3_QUOTER_ABI,
          functionName: "quoteExactInputSingle",
          args: [
            {
              tokenIn: WETH_ADDR,
              tokenOut,
              amountIn: amountInWei,
              fee,
              sqrtPriceLimitX96: 0n,
            },
          ],
        });
        const out = (res.result as readonly [bigint, ...unknown[]])[0];
        if (out > bestOut) {
          bestOut = out;
          bestPath = encodePacked(["address", "uint24", "address"], [WETH_ADDR, fee, tokenOut]);
        }
      } catch {}
    }

    // 2) Try 2-hop WETH -> USDC -> tokenOut
    for (const f1 of [500, 3000]) {
      for (const f2 of [3000, 10000, 500]) {
        try {
          const path = encodePacked(
            ["address", "uint24", "address", "uint24", "address"],
            [WETH_ADDR, f1, USDC_ADDR, f2, tokenOut]
          );
          const res = await publicClient.simulateContract({
            address: QUOTER_ADDR,
            abi: UNISWAP_V3_QUOTER_ABI,
            functionName: "quoteExactInput",
            args: [path, amountInWei],
          });
          const out = (res.result as readonly [bigint, ...unknown[]])[0];
          if (out > bestOut) {
            bestOut = out;
            bestPath = path;
          }
        } catch {}
      }
    }

    return bestPath ?? encodePacked(["address", "uint24", "address"], [WETH_ADDR, 10000, tokenOut]);
  };

  const handleBuyBasket = async () => {
    if (!isConnected || !walletClient || !userAddress) {
      setShowConnectModal(true);
      return;
    }
    setErrMsg(null);
    setTxHash(null);
    setBuying(true);
    try {
      if (chainId !== 57073) {
        setStatusMsg("Switching wallet to Ink Mainnet (57073)...");
        await switchChain(57073);
      }

      const totalWei = parseEther(ethAmount || "0");
      if (totalWei <= 0n) throw new Error("Enter an ETH amount greater than 0.");
      if (ethBal > 0n && totalWei > ethBal) {
        throw new Error(`Insufficient ETH balance (${Number(formatEther(ethBal)).toFixed(5)} ETH available).`);
      }

      setStatusMsg(`Finding optimal Ink liquidity paths for ${activeBasket.assets.length} xStocks...`);
      const legs: Array<{ path: `0x${string}`; weightBps: number; minAmountOut: bigint }> = [];
      for (const asset of activeBasket.assets) {
        const legIn = (totalWei * BigInt(asset.weightBps)) / 10000n;
        const path = await findBestPath(asset.address, legIn > 0n ? legIn : 1n);
        legs.push({
          path,
          weightBps: asset.weightBps,
          minAmountOut: 0n,
        });
      }

      setStatusMsg(`Executing 1-transaction purchase of ${activeBasket.name}...`);
      const hash = await walletClient.writeContract({
        address: BASKET_ROUTER_ADDR,
        abi: BASKET_ABI,
        functionName: "buyBasketWithETH",
        args: [legs, userAddress, activeBasket.id],
        value: totalWei,
        chain: walletClient.chain,
        account: walletClient.account!,
      });

      await publicClient.waitForTransactionReceipt({ hash });
      setTxHash(hash);
      setStatusMsg(`${activeBasket.name} delivered to your wallet in 1 atomic transaction!`);
    } catch (e: any) {
      setErrMsg(e?.shortMessage || e?.message || "Basket purchase failed");
      setStatusMsg(null);
    } finally {
      setBuying(false);
    }
  };

  return (
    <main className="w-full max-w-6xl mx-auto px-4 sm:px-6 pt-8 pb-20 space-y-8">
      {/* Header */}
      <header className="space-y-2.5 max-w-3xl">
        <div className="inline-flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.14em] text-[#059669] font-semibold">
          <Layers className="w-3.5 h-3.5" /> MERIDIAN One-Click xStock Baskets · Ink Mainnet (57073)
        </div>
        <h1 className="font-serif text-4xl sm:text-5xl text-[#0B0D12] leading-tight">
          Curated on-chain equity baskets in{" "}
          <em className="italic text-[#059669]">one transaction</em>.
        </h1>
        <p className="text-sm text-[#525B6C] leading-relaxed">
          Buy a diversified portfolio of official Ink xStocks (such as{" "}
          <strong className="text-[#0B0D12]">AI xStock Basket: wNVDAx + wANTx + wPLTRx</strong>) with
          Native ETH in a single atomic on-chain swap via{" "}
          <a
            href={`https://explorer.inkonchain.com/address/${BASKET_ROUTER_ADDR}`}
            target="_blank"
            rel="noreferrer"
            className="font-mono text-xs text-[#059669] hover:underline"
          >
            MeridianXStockBasket ({BASKET_ROUTER_ADDR.slice(0, 6)}…{BASKET_ROUTER_ADDR.slice(-4)}) ↗
          </a>
          .
        </p>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Basket Cards */}
        <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
          {CURATED_BASKETS.map((b) => {
            const active = b.id === activeBasket.id;
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => {
                  setSelectedId(b.id);
                  setErrMsg(null);
                  setTxHash(null);
                }}
                className={`banknote-card p-5 text-left space-y-4 transition ${
                  active
                    ? "border-[#059669] ring-1 ring-[#059669]/30 bg-[#F9FEFB]"
                    : "hover:border-[#0B0D12]/35"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-mono uppercase tracking-[0.12em] px-2 py-0.5 bg-[#0B0D12] text-[#10B981]">
                    {b.tag}
                  </span>
                  <span className="text-[11px] font-mono text-[#525B6C]">
                    {b.assets.length} xStocks · 1 tx
                  </span>
                </div>

                <div>
                  <h2 className="font-serif text-2xl text-[#0B0D12]">{b.name}</h2>
                  <p className="text-xs text-[#525B6C] mt-1 leading-relaxed">{b.description}</p>
                </div>

                <div className="space-y-2 pt-2 border-t border-[#ECEEF2]">
                  {b.assets.map((a) => (
                    <div key={a.symbol} className="flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-2 font-medium text-[#0B0D12]">
                        <StockBadge symbol={a.symbol} size="sm" />
                        <span>{a.xSymbol}</span>
                        <span className="text-[11px] text-[#6B7280]">{a.name}</span>
                      </span>
                      <span className="font-mono font-semibold text-[#059669]">
                        {(a.weightBps / 100).toFixed(0)}%
                      </span>
                    </div>
                  ))}
                </div>
              </button>
            );
          })}
        </div>

        {/* Right: One-Click Purchase Box */}
        <aside className="lg:col-span-5 banknote-card p-6 space-y-5 lg:sticky lg:top-24">
          <div className="flex items-center justify-between pb-3 border-b border-[#ECEEF2]">
            <div>
              <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-[#059669]">
                Atomic 1-Tx Execution
              </div>
              <h3 className="font-serif text-2xl text-[#0B0D12]">{activeBasket.name}</h3>
            </div>
            <Sparkles className="w-5 h-5 text-[#059669]" />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-[#525B6C]">
              <span>Pay with Native ETH</span>
              <span className="font-mono">Bal: {Number(formatEther(ethBal)).toFixed(5)} ETH</span>
            </div>
            <input
              type="number"
              min="0"
              step="any"
              value={ethAmount}
              onChange={(e) => setEthAmount(e.target.value)}
              placeholder="0.05"
              className="w-full px-3.5 py-3 text-xl font-mono bg-white border border-[#E2E4EA] text-[#0B0D12]"
            />
            <div className="flex items-center gap-1.5">
              {["0.01", "0.05", "0.1", "0.5"].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setEthAmount(preset)}
                  className="px-2.5 py-1 text-[11px] font-mono border border-[#E2E4EA] hover:border-[#0B0D12] bg-[#FAFAFB]"
                >
                  {preset} ETH
                </button>
              ))}
            </div>
          </div>

          {/* Allocation Preview */}
          <div className="space-y-2 p-3.5 bg-[#FAFAFB] border border-[#ECEEF2]">
            <div className="text-[10px] font-mono uppercase tracking-[0.12em] text-[#525B6C] flex items-center gap-1">
              <TrendingUp className="w-3 h-3 text-[#059669]" /> Basket Allocation Split
            </div>
            {activeBasket.assets.map((a) => {
              const legEth = (Number(ethAmount || 0) * a.weightBps) / 10000;
              return (
                <div key={a.symbol} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono font-semibold text-[#0B0D12]">
                      {a.xSymbol} ({(a.weightBps / 100).toFixed(0)}%)
                    </span>
                    <span className="font-mono text-[#525B6C]">{legEth.toFixed(4)} ETH</span>
                  </div>
                  <div className="h-1.5 w-full bg-[#E5E7EB] overflow-hidden">
                    <div
                      className="h-full bg-[#059669]"
                      style={{ width: `${a.weightBps / 100}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {statusMsg && (
            <div className="p-3 bg-[#F0FDF7] border border-[#059669]/30 text-xs text-[#065F46] flex items-center gap-2">
              {buying ? <Loader2 className="w-4 h-4 animate-spin shrink-0" /> : <CheckCircle2 className="w-4 h-4 shrink-0" />}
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
              View Atomic Basket Tx ({txHash.slice(0, 10)}…) <ExternalLink className="w-3 h-3" />
            </a>
          )}

          <button
            type="button"
            disabled={buying}
            onClick={handleBuyBasket}
            className="banknote-btn-primary w-full py-3.5 text-xs font-mono uppercase tracking-[0.14em] font-semibold disabled:opacity-50"
          >
            {!isConnected
              ? "Connect Wallet to Buy Basket"
              : buying
              ? "Purchasing Basket..."
              : `Buy ${activeBasket.name} in 1 Tx`}
          </button>
        </aside>
      </div>
    </main>
  );
}

export default BasketsPage;
