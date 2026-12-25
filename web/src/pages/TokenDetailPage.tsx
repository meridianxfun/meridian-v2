import { useEffect, useMemo, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { parseEther, formatEther, parseUnits, formatUnits, parseAbiItem, decodeEventLog, zeroAddress, type Address } from "viem";
import {
  ArrowLeft,
  Copy,
  Check,
  ExternalLink,
  Lock,
  Flame,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { useLaunchpadData, useDeployment, sqrtPriceX96ToAnchorPrice } from "../hooks/useLaunchpadData";
import { MERIDIAN_V4_ADDRESSES, MERIDIAN_V4_FACTORY_ABI } from "../config/v4";
import { useWallet } from "../context/WalletContext";
import {
  ANCHOR_TOKEN_ABI,
  DEEP_FACTORY_ABI,
  UNISWAP_V3_QUOTER_ABI,
  UNISWAP_V3_ROUTER_ABI,
  WETH_ABI,
} from "../config/abis";
import { getExplorerUrl } from "../config/chains";
import { getStockMeta, getPairTicker, getAnchorDecimals } from "../config/stocks";
import { StockBadge, TokenAvatar, OfficialTokenBadge, isOfficialToken, formatUsd, formatCompact, shortAddr } from "../components/Brand";
import { InkAddress } from "../components/InkAddress";
import { TokenChart } from "../components/TokenChart";
import { ShareCardModal } from "../components/ShareCardModal";

interface SwapEventItem {
  txHash: string;
  trader: string;
  isBuy: boolean;
  anchorAmount: number;
  tokenAmount: number;
  spotPriceAnchor: number;
  timestamp: number;
}

interface HolderItem {
  address: string;
  balance: number;
  pct: number;
  tag?: "Pool" | "Burned" | "Creator";
}

function formatAge(tsSec: number): string {
  if (!tsSec) return "—";
  const diff = Math.max(0, Math.floor(Date.now() / 1000) - tsSec);
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

const V3_SWAP_EVENT = parseAbiItem(
  "event Swap(address indexed sender, address indexed recipient, int256 amount0, int256 amount1, uint160 sqrtPriceX96, uint128 liquidity, int24 tick)"
);
const V4_SWAP_EVENT = parseAbiItem(
  "event Swap(bytes32 indexed id, address indexed sender, int128 amount0, int128 amount1, uint160 sqrtPriceX96, uint128 liquidity, int24 tick, uint24 fee)"
);

export function TokenDetailPage() {
  const { address: tokenParam } = useParams<{ address: string }>();
  const navigate = useNavigate();
  const { tokens, loading, refresh } = useLaunchpadData();
  const { deployment } = useDeployment();
  const {
    address: userAddress,
    isConnected,
    walletClient,
    publicClient,
    selectedChainId,
    chainId,
    switchChain,
    setShowConnectModal,
  } = useWallet();

  const token = useMemo(
    () => tokens.find((t) => t.address.toLowerCase() === (tokenParam || "").toLowerCase()) ?? null,
    [tokens, tokenParam]
  );

  const [copied, setCopied] = useState<string | null>(null);
  const [slippagePct, setSlippagePct] = useState<number>(1);

  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [amount, setAmount] = useState("1");
  const [quoteOut, setQuoteOut] = useState<number>(0);
  const [quoteOutWei, setQuoteOutWei] = useState<bigint>(0n);
  const [anchorBal, setAnchorBal] = useState<number>(0);
  const [tokenBal, setTokenBal] = useState<number>(0);
  const [shareCardOpen, setShareCardOpen] = useState(false);
  const [poolAnchorBal, setPoolAnchorBal] = useState<number>(0);
  const [poolTokenBal, setPoolTokenBal] = useState<number>(0);
  const [swapLogs, setSwapLogs] = useState<SwapEventItem[]>([]);
  const [holders, setHolders] = useState<HolderItem[]>([]);
  const [activityTab, setActivityTab] = useState<"trades" | "holders">("trades");
  const [busy, setBusy] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [retryDoneFor, setRetryDoneFor] = useState<string>("");
  const [cycling, setCycling] = useState(false);
  const [txMsg, setTxMsg] = useState<string | null>(null);
  const [txErr, setTxErr] = useState<string | null>(null);
  const [lastTxHash, setLastTxHash] = useState<string | null>(null);

  // Fetch real on-chain Uniswap V4 Swap history (Blockscout API full history + live RPC latest 950 blocks) & Top Holders
  useEffect(() => {
    if (!token || !token.isLive) return;
    let cancelled = false;
    (async () => {
      const aDec = getAnchorDecimals(token.anchorSymbol);
      const tokenIs0 = token.address.toLowerCase() < token.anchorToken.toLowerCase();
      const byTx = new Map<string, SwapEventItem>();

      const parseV3Swap = (
        txHash: string,
        recipient: string,
        amount0: bigint,
        amount1: bigint,
        sqrtPriceX96: bigint,
        ts: number
      ): SwapEventItem => {
        const tokenDelta = tokenIs0 ? amount0 : amount1;
        const anchorDelta = tokenIs0 ? amount1 : amount0;
        const isBuy = tokenDelta < 0n;
        const absTok = tokenDelta < 0n ? -tokenDelta : tokenDelta;
        const absAnc = anchorDelta < 0n ? -anchorDelta : anchorDelta;
        return {
          txHash,
          trader: recipient,
          isBuy,
          anchorAmount: Number(formatUnits(absAnc, aDec)),
          tokenAmount: Number(formatEther(absTok)),
          spotPriceAnchor: sqrtPriceX96ToAnchorPrice(sqrtPriceX96, token.address, token.anchorToken, aDec),
          timestamp: ts,
        };
      };

      // 0) Live on-chain Bonding Curve pool reserves
      try {
        if (token.isV4) {
          // For V4, PoolManager is a singleton shared across all Ink pools, so ONLY read this token's balance there.
          // Anchor (ETH) in curve is derived from this pool's net V4 swap inflows below.
          const pTok = await publicClient.readContract({
            address: token.address,
            abi: ANCHOR_TOKEN_ABI,
            functionName: "balanceOf",
            args: [MERIDIAN_V4_ADDRESSES.poolManager],
          });
          if (!cancelled) {
            setPoolTokenBal(Number(formatEther(pTok as bigint)));
          }
        } else {
          const [pAnc, pTok] = await Promise.all([
            publicClient.readContract({
              address: token.anchorToken,
              abi: ANCHOR_TOKEN_ABI,
              functionName: "balanceOf",
              args: [token.pool],
            }),
            publicClient.readContract({
              address: token.address,
              abi: ANCHOR_TOKEN_ABI,
              functionName: "balanceOf",
              args: [token.pool],
            }),
          ]);
          if (!cancelled) {
            setPoolAnchorBal(Number(formatUnits(pAnc as bigint, aDec)));
            setPoolTokenBal(Number(formatEther(pTok as bigint)));
          }
        }
      } catch {}

      if (token.isV4 && token.v4PoolId) {
        // V4 Swap events are emitted by singleton PoolManager indexed by v4PoolId
        const isEthQuote = token.anchorSymbol === "ETH";
        const v4QuoteAddr = isEthQuote ? zeroAddress : token.anchorToken;
        const v4TokenIs0 = token.address.toLowerCase() < v4QuoteAddr.toLowerCase();
        const parseV4Swap = (
          txHash: string,
          sender: string,
          amount0: bigint,
          amount1: bigint,
          sqrtPriceX96: bigint,
          ts: number
        ): SwapEventItem => {
          const tokenDelta = v4TokenIs0 ? amount0 : amount1;
          const anchorDelta = v4TokenIs0 ? amount1 : amount0;
          // In V4 Swap event, positive tokenDelta = caller received token (Buy)
          const isBuy = tokenDelta > 0n;
          const absTok = tokenDelta < 0n ? -tokenDelta : tokenDelta;
          const absAnc = anchorDelta < 0n ? -anchorDelta : anchorDelta;
          return {
            txHash,
            trader: sender,
            isBuy,
            anchorAmount: Number(formatUnits(absAnc, aDec)),
            tokenAmount: Number(formatEther(absTok)),
            spotPriceAnchor: sqrtPriceX96ToAnchorPrice(sqrtPriceX96, token.address, v4QuoteAddr, aDec),
            timestamp: ts,
          };
        };

        // 1) Live Ink RPC getLogs on PoolManager filtered by v4PoolId
        try {
          const latest = await publicClient.getBlockNumber();
          const spans = [9500n, 950n];
          let v4Logs: any[] = [];
          for (const span of spans) {
            try {
              const fromBlock = latest > span ? latest - span : 0n;
              v4Logs = await publicClient.getLogs({
                address: MERIDIAN_V4_ADDRESSES.poolManager,
                event: V4_SWAP_EVENT,
                args: { id: token.v4PoolId },
                fromBlock,
                toBlock: latest,
              });
              break;
            } catch {}
          }
          const nowSec = Math.floor(Date.now() / 1000);
          for (const l of v4Logs) {
            const key = `${l.transactionHash}-${l.logIndex ?? 0}`;
            const estTs = l.blockNumber
              ? Math.max(token.createdAt || 0, nowSec - Number(latest - l.blockNumber))
              : nowSec;
            byTx.set(
              key,
              parseV4Swap(
                l.transactionHash,
                String(l.args.sender ?? ""),
                l.args.amount0 ?? 0n,
                l.args.amount1 ?? 0n,
                l.args.sqrtPriceX96 ?? 0n,
                estTs
              )
            );
          }
        } catch {}

        // 2) Fallback/enrich with Blockscout ERC-20 token transfers involving PoolManager for older history
        if (byTx.size === 0) {
          try {
            const tRes = await fetch(
              `https://explorer.inkonchain.com/api/v2/tokens/${token.address}/transfers`
            );
            if (tRes.ok) {
              const tJson = await tRes.json();
              const pmLower = MERIDIAN_V4_ADDRESSES.poolManager.toLowerCase();
              const facLower = MERIDIAN_V4_ADDRESSES.factory.toLowerCase();
              for (const it of tJson.items || []) {
                const fromL = String(it.from?.hash || "").toLowerCase();
                const toL = String(it.to?.hash || "").toLowerCase();
                if (fromL !== pmLower && toL !== pmLower) continue;
                if (fromL === facLower || toL === facLower) continue;
                const txHash = String(it.transaction_hash || it.tx_hash || "");
                if (!txHash) continue;
                const isBuy = fromL === pmLower;
                const tokAmt = Number(formatEther(BigInt(it.total?.value || "0")));
                const spot = token.spotPriceAnchor || 1e-8;
                const ts = it.timestamp
                  ? Math.floor(Date.parse(it.timestamp) / 1000)
                  : Math.floor(Date.now() / 1000);
                byTx.set(`${txHash}-${it.log_index ?? 0}`, {
                  txHash,
                  trader: isBuy ? String(it.to?.hash || "") : String(it.from?.hash || ""),
                  isBuy,
                  anchorAmount: tokAmt * spot,
                  tokenAmount: tokAmt,
                  spotPriceAnchor: spot,
                  timestamp: ts,
                });
              }
            }
          } catch {}
        }

        if (!cancelled) {
          const merged = Array.from(byTx.values()).sort((a, b) => a.timestamp - b.timestamp);
          const netAnchorInCurve = Math.max(
            0,
            merged.reduce((acc, s) => acc + (s.isBuy ? s.anchorAmount : -s.anchorAmount), 0)
          );
          setPoolAnchorBal(netAnchorInCurve);
          setSwapLogs(merged);
        }
      } else {
      // 1) Blockscout API v2 for complete historical pool logs
      try {
        const res = await fetch(
          `https://explorer.inkonchain.com/api/v2/addresses/${token.pool}/logs`
        );
        if (res.ok) {
          const json = await res.json();
          for (const item of json.items || []) {
            try {
              const topics = (item.topics || []).filter(Boolean);
              if (topics.length === 0) continue;
              const decoded = decodeEventLog({
                abi: [V3_SWAP_EVENT],
                data: item.data,
                topics: topics as [`0x${string}`, ...`0x${string}`[]],
              });
              const txHash = String(item.transaction_hash || "");
              if (!txHash) continue;
              const ts = item.block_timestamp
                ? Math.floor(Date.parse(item.block_timestamp) / 1000)
                : Math.floor(Date.now() / 1000);
              byTx.set(
                `${txHash}-${item.index ?? 0}`,
                parseV3Swap(
                  txHash,
                  String(decoded.args.recipient ?? decoded.args.sender ?? ""),
                  decoded.args.amount0 ?? 0n,
                  decoded.args.amount1 ?? 0n,
                  decoded.args.sqrtPriceX96 ?? 0n,
                  ts
                )
              );
            } catch {}
          }
        }
      } catch {}

      // 2) Live Ink RPC getLogs over latest 950 blocks (stays under 1000-block RPC cap) for instant fresh swaps
      try {
        const latest = await publicClient.getBlockNumber();
        const fromBlock = latest > 950n ? latest - 950n : 0n;
        const logs = await publicClient.getLogs({
          address: token.pool,
          event: V3_SWAP_EVENT,
          fromBlock,
          toBlock: latest,
        });
        const nowSec = Math.floor(Date.now() / 1000);
        for (const l of logs) {
          const key = `${l.transactionHash}-${l.logIndex ?? 0}`;
          if (byTx.has(key)) continue;
          byTx.set(
            key,
            parseV3Swap(
              l.transactionHash,
              String(l.args.recipient ?? l.args.sender ?? ""),
              l.args.amount0 ?? 0n,
              l.args.amount1 ?? 0n,
              l.args.sqrtPriceX96 ?? 0n,
              nowSec
            )
          );
        }
      } catch {}

      if (!cancelled) {
        const merged = Array.from(byTx.values()).sort((a, b) => a.timestamp - b.timestamp);
        setSwapLogs(merged);
      }
      }

      // 3) Top Holders from Ink Explorer Blockscout API v2
      try {
        const hRes = await fetch(
          `https://explorer.inkonchain.com/api/v2/tokens/${token.address}/holders`
        );
        if (hRes.ok) {
          const hJson = await hRes.json();
          const poolLower = token.pool.toLowerCase();
          const creatorLower = token.creator.toLowerCase();
          const deadLower = "0x000000000000000000000000000000000000dead";
          const zeroLower = "0x0000000000000000000000000000000000000000";
          const parsedHolders: HolderItem[] = (hJson.items || []).map((item: any) => {
            const addr = String(item.address?.hash || "");
            const addrL = addr.toLowerCase();
            const bal = Number(formatEther(BigInt(item.value || "0")));
            const pct = token.totalSupply > 0 ? (bal / token.totalSupply) * 100 : 0;
            let tag: HolderItem["tag"];
            if (addrL === poolLower) tag = "Pool";
            else if (addrL === deadLower || addrL === zeroLower) tag = "Burned";
            else if (addrL === creatorLower) tag = "Creator";
            return { address: addr, balance: bal, pct, tag };
          });
          if (!cancelled) setHolders(parsedHolders);
        }
      } catch {}
    })();
    return () => {
      cancelled = true;
    };
  }, [token?.pool, token?.address, token?.tradeCount, token?.totalSupply, token?.creator, publicClient]);

  // Fetch live wallet balances & quote
  useEffect(() => {
    if (!token || !token.isLive) return;
    let cancelled = false;
    (async () => {
      try {
        if (userAddress) {
          const WETH_ADDR = "0x4200000000000000000000000000000000000006";
          const isWeth = token.anchorToken.toLowerCase() === WETH_ADDR;
          const [aBal, tBal, nativeBal] = await Promise.all([
            publicClient.readContract({
              address: token.anchorToken,
              abi: ANCHOR_TOKEN_ABI,
              functionName: "balanceOf",
              args: [userAddress],
            }),
            publicClient.readContract({
              address: token.address,
              abi: ANCHOR_TOKEN_ABI,
              functionName: "balanceOf",
              args: [userAddress],
            }),
            isWeth ? publicClient.getBalance({ address: userAddress }) : Promise.resolve(0n),
          ]);
          const aDec = getAnchorDecimals(token.anchorSymbol);
          if (!cancelled) {
            setAnchorBal(Number(formatUnits(isWeth ? aBal + nativeBal : aBal, aDec)));
            setTokenBal(Number(formatEther(tBal)));
          }
        }

        const num = Number(amount);
        if (num > 0 && token.isV4) {
          const feeRate = Math.min(0.25, Math.max(0.001, (token.tradeFeeBps || 100) / 10000));
          const spot = token.spotPriceAnchor > 0 ? token.spotPriceAnchor : 1e-8;
          const est = side === "buy" ? (num * (1 - feeRate)) / spot : num * spot * (1 - feeRate);
          if (!cancelled) {
            setQuoteOut(est);
            setQuoteOutWei(0n);
          }
          return;
        }
        const quoterAddr = deployment?.uniswapV3?.quoterV2;
        const poolFee = deployment?.uniswapV3?.poolFee ?? 10000;
        if (num > 0 && quoterAddr) {
          const aDec = getAnchorDecimals(token.anchorSymbol);
          const wei = side === "buy" ? parseUnits(amount, aDec) : parseEther(amount);
          const tokenIn = side === "buy" ? token.anchorToken : token.address;
          const tokenOut = side === "buy" ? token.address : token.anchorToken;
          const sim = await publicClient.simulateContract({
            address: quoterAddr,
            abi: UNISWAP_V3_QUOTER_ABI,
            functionName: "quoteExactInputSingle",
            args: [
              {
                tokenIn,
                tokenOut,
                amountIn: wei,
                fee: poolFee,
                sqrtPriceLimitX96: 0n,
              },
            ],
          });
          const out = sim.result[0];
          if (!cancelled) {
            setQuoteOutWei(out);
            setQuoteOut(Number(side === "buy" ? formatEther(out) : formatUnits(out, aDec)));
          }
        } else {
          if (!cancelled) {
            setQuoteOutWei(0n);
            setQuoteOut(0);
          }
        }
      } catch {}
    })();
    return () => {
      cancelled = true;
    };
  }, [token, userAddress, amount, side, publicClient]);

  const parsedSocials = useMemo(() => {
    if (!token?.socials) return {} as Record<string, string>;
    try {
      const j = JSON.parse(token.socials);
      if (j && typeof j === "object") return j as Record<string, string>;
    } catch {
      if (token.socials.startsWith("http")) return { website: token.socials };
    }
    return {} as Record<string, string>;
  }, [token?.socials]);

  useEffect(() => {
    const key = (tokenParam || "").toLowerCase();
    if (!key || token || retryDoneFor === key) return;
    let cancelled = false;
    setRetrying(true);
    (async () => {
      for (let attempt = 0; attempt < 3; attempt++) {
        if (cancelled) return;
        await refresh();
        if (cancelled) return;
        if (attempt < 2) await new Promise((r) => setTimeout(r, 1500));
      }
      if (!cancelled) {
        setRetryDoneFor(key);
        setRetrying(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [tokenParam, token, retryDoneFor, refresh]);

  if (!token) {
    if (loading || retrying || (tokenParam && retryDoneFor !== tokenParam.toLowerCase())) {
      return (
        <main className="w-full max-w-3xl mx-auto px-4 pt-20 text-center space-y-3">
          <Loader2 className="w-6 h-6 animate-spin text-emerald-600 mx-auto" />
          <p className="text-sm text-[#525866]">Syncing token from Ink Mainnet...</p>
        </main>
      );
    }
    return (
      <main className="w-full max-w-3xl mx-auto px-4 pt-16 text-center">
        <p className="text-sm text-[#525866]">Token not found on Ink Mainnet.</p>
        <button
          type="button"
          onClick={() => navigate("/tokens")}
          className="mt-4 swiss-btn-primary px-5 py-2.5 rounded-full text-xs font-semibold"
        >
          Back to markets
        </button>
      </main>
    );
  }

  const copyText = (key: string, val: string) => {
    navigator.clipboard.writeText(val);
    setCopied(key);
    setTimeout(() => setCopied(null), 1500);
  };

  const setAmountPct = (pct: number) => {
    const bal = side === "buy" ? anchorBal : tokenBal;
    if (bal <= 0) return;
    const floored = Math.floor(bal * pct * 1e6) / 1e6;
    const val = floored.toFixed(6).replace(/\.?0+$/, "");
    setAmount(val || "0");
  };

  const handleSwap = async () => {
    setTxErr(null);
    setTxMsg(null);
    if (!isConnected || !walletClient || !userAddress) {
      setShowConnectModal(true);
      return;
    }
    if (!token.isLive) {
      setTxErr("Pool not deployed on this chain.");
      return;
    }
    const num = Number(amount);
    if (!num || num <= 0) return;

    setBusy(true);
    try {
      if (chainId !== selectedChainId) await switchChain(selectedChainId);
      const aDec = getAnchorDecimals(token.anchorSymbol);
      const pTick = getPairTicker(token.anchorSymbol);
      const wei = side === "buy" ? parseUnits(amount, aDec) : parseEther(amount);

      if (token.isV4) {
        const isEthQuote = token.anchorSymbol === "ETH";
        const v4Quote = (isEthQuote ? zeroAddress : token.anchorToken) as Address;
        const [currency0, currency1] =
          v4Quote.toLowerCase() < token.address.toLowerCase()
            ? [v4Quote, token.address]
            : [token.address, v4Quote];
        const key = {
          currency0,
          currency1,
          fee: MERIDIAN_V4_ADDRESSES.dynamicFeeFlag,
          tickSpacing: MERIDIAN_V4_ADDRESSES.defaultTickSpacing,
          hooks: MERIDIAN_V4_ADDRESSES.hook,
        };
        const zeroForOne =
          side === "buy"
            ? v4Quote.toLowerCase() === currency0.toLowerCase()
            : token.address.toLowerCase() === currency0.toLowerCase();

        const needsApproval = side === "sell" || !isEthQuote;
        if (needsApproval) {
          const spendTokenV4 = side === "buy" ? v4Quote : token.address;
          const allowanceV4 = await publicClient.readContract({
            address: spendTokenV4,
            abi: ANCHOR_TOKEN_ABI,
            functionName: "allowance",
            args: [userAddress, MERIDIAN_V4_ADDRESSES.factory],
          });
          if (allowanceV4 < wei) {
            setTxMsg(`Approving ${side === "buy" ? pTick : "$" + token.symbol} for Uniswap V4...`);
            const appHash = await walletClient.writeContract({
              address: spendTokenV4,
              abi: ANCHOR_TOKEN_ABI,
              functionName: "approve",
              args: [MERIDIAN_V4_ADDRESSES.factory, wei * 10n],
              chain: walletClient.chain,
              account: walletClient.account!,
            });
            await publicClient.waitForTransactionReceipt({ hash: appHash });
          }
        }

        setTxMsg(
          side === "buy"
            ? `Buying $${token.symbol} with ${amount} ${pTick} on Uniswap V4...`
            : `Selling ${amount} $${token.symbol} for ${pTick} on Uniswap V4...`
        );
        const swapHash = await walletClient.writeContract({
          address: MERIDIAN_V4_ADDRESSES.factory,
          abi: MERIDIAN_V4_FACTORY_ABI,
          functionName: "swapExactIn",
          args: [key, zeroForOne, wei, 0n],
          value: side === "buy" && isEthQuote ? wei : 0n,
          chain: walletClient.chain,
          account: walletClient.account!,
        });
        await publicClient.waitForTransactionReceipt({ hash: swapHash });
        setLastTxHash(swapHash);
        setTxMsg(
          side === "buy"
            ? `Bought $${token.symbol} via Uniswap V4!`
            : `Sold ${amount} $${token.symbol} via Uniswap V4!`
        );
        await refresh();
        return;
      }

      const spendToken = side === "buy" ? token.anchorToken : token.address;

      const WETH_ADDR = "0x4200000000000000000000000000000000000006";
      if (side === "buy" && token.anchorToken.toLowerCase() === WETH_ADDR) {
        const wethBal = await publicClient.readContract({
          address: token.anchorToken,
          abi: WETH_ABI,
          functionName: "balanceOf",
          args: [userAddress],
        });
        if (wethBal < wei) {
          const wrapNeeded = wei - wethBal;
          setTxMsg(`Wrapping ${Number(formatUnits(wrapNeeded, 18)).toFixed(5)} native ETH → WETH...`);
          const wrapHash = await walletClient.writeContract({
            address: token.anchorToken,
            abi: WETH_ABI,
            functionName: "deposit",
            value: wrapNeeded,
            chain: walletClient.chain,
            account: walletClient.account!,
          });
          await publicClient.waitForTransactionReceipt({ hash: wrapHash });
        }
      }

      const routerAddr = deployment?.uniswapV3?.swapRouter;
      const poolFee = deployment?.uniswapV3?.poolFee ?? 10000;
      if (!routerAddr) throw new Error("Uniswap V4 router not configured.");

      const allowance = await publicClient.readContract({
        address: spendToken,
        abi: ANCHOR_TOKEN_ABI,
        functionName: "allowance",
        args: [userAddress, routerAddr],
      });
      if (allowance < wei) {
        setTxMsg(`Approving ${amount} ${side === "buy" ? pTick : token.symbol}...`);
        const appHash = await walletClient.writeContract({
          address: spendToken,
          abi: ANCHOR_TOKEN_ABI,
          functionName: "approve",
          args: [routerAddr, wei],
          chain: walletClient.chain,
          account: walletClient.account!,
        });
        await publicClient.waitForTransactionReceipt({ hash: appHash });
      }

      const bps = BigInt(Math.round((100 - slippagePct) * 100));
      const minOut = quoteOutWei > 0n ? (quoteOutWei * bps) / 10000n : 0n;

      setTxMsg(side === "buy" ? `Buying $${token.symbol} on Uniswap V4...` : `Selling $${token.symbol} on Uniswap V4...`);
      const swapHash = await walletClient.writeContract({
        address: routerAddr,
        abi: UNISWAP_V3_ROUTER_ABI,
        functionName: "exactInputSingle",
        args: [
          {
            tokenIn: side === "buy" ? token.anchorToken : token.address,
            tokenOut: side === "buy" ? token.address : token.anchorToken,
            fee: poolFee,
            recipient: userAddress,
            amountIn: wei,
            amountOutMinimum: minOut,
            sqrtPriceLimitX96: 0n,
          },
        ],
        chain: walletClient.chain,
        account: walletClient.account!,
      });
      const swapReceipt = await publicClient.waitForTransactionReceipt({ hash: swapHash });
      if (swapReceipt.status === "reverted") {
        throw new Error("Swap transaction reverted on-chain.");
      }
      setLastTxHash(swapHash);
      setTxMsg(side === "buy" ? `Bought $${token.symbol} on Uniswap V4 (Ink).` : `Sold $${token.symbol} on Uniswap V4 (Ink).`);
      await refresh();
    } catch (e: any) {
      setTxErr(e?.shortMessage || e?.message || "Swap failed");
    } finally {
      setBusy(false);
    }
  };

  const handleCycleFees = async () => {
    setTxErr(null);
    setTxMsg(null);
    if (token.isV4) {
      setCycling(true);
      try {
        const res = await fetch("https://meridian-buyback-keeper.quivertrade1.workers.dev/trigger", {
          method: "POST",
        });
        const json = await res.json().catch(() => null);
        if (json?.action === "executed_buyback" && json?.txHash) {
          setLastTxHash(json.txHash);
          setTxMsg("Autonomous Buyback & Burn Keeper executed pending ETH fees!");
        } else {
          setTxMsg(
            `V4 dynamic swap fees (${(token.tradeFeeBps / 100).toFixed(1)}%) accrue automatically on-chain via Uniswap V4 PoolManager & 24/7 Keeper.`
          );
        }
        await refresh();
      } catch {
        setTxMsg("V4 dynamic swap fees accrue automatically on-chain via Uniswap V4 PoolManager.");
      } finally {
        setCycling(false);
      }
      return;
    }
    if (!isConnected || !walletClient || !deployment?.deepFactory) {
      setShowConnectModal(true);
      return;
    }
    setCycling(true);
    try {
      if (chainId !== selectedChainId) await switchChain(selectedChainId);
      const hash = await walletClient.writeContract({
        address: deployment.deepFactory,
        abi: DEEP_FACTORY_ABI,
        functionName: "collectFees",
        args: [token.address],
        chain: walletClient.chain,
        account: walletClient.account!,
      });
      await publicClient.waitForTransactionReceipt({ hash });
      setLastTxHash(hash);
      setTxMsg(`Collected $${token.symbol} LP fees — burned token fees & distributed creator share.`);
      await refresh();
    } catch (e: any) {
      setTxErr(e?.shortMessage || e?.message || "No fees to collect yet");
    } finally {
      setCycling(false);
    }
  };

  const pairTicker = getPairTicker(token.anchorSymbol);
  const anchorPriceUsd = token.anchorPriceUsd || getStockMeta(token.anchorSymbol).priceUsd;
  const displayHeadline = formatUsd(token.fdvUsd);

  return (
    <main className="w-full max-w-5xl mx-auto px-4 sm:px-6 pt-5 pb-24 sm:pb-12 space-y-5">
      {/* Top Bar — Clean 2-row mobile layout, single-row desktop */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 text-xs text-[#525866]">
        <div className="flex items-center justify-between sm:justify-start gap-2.5">
          <button
            type="button"
            onClick={() => navigate("/tokens")}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white border border-[#E2E4EA] text-[#0B0D12] font-semibold hover:bg-[#F3F4F6] transition whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Markets
          </button>

          <button
            type="button"
            onClick={() => copyText("ca", token.address)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-[#E2E4EA] font-mono text-[#525866] hover:text-[#0B0D12] transition whitespace-nowrap shrink-0"
          >
            {shortAddr(token.address)}
            {copied === "ca" ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
          </button>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-0.5 sm:pb-0">
          <button
            type="button"
            onClick={() => setShareCardOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#0B0D12] text-white font-semibold hover:bg-[#1F2430] transition whitespace-nowrap shrink-0"
          >
            PnL Card
          </button>
          <button
            type="button"
            onClick={() => copyText("share", window.location.href)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-[#E2E4EA] text-[#0B0D12] font-semibold hover:bg-[#F3F4F6] transition whitespace-nowrap shrink-0"
          >
            {copied === "share" ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            {copied === "share" ? "Copied" : "Share"}
          </button>
          <button
            type="button"
            onClick={async () => {
              try {
                const eth = (window as any).ethereum;
                if (!eth) return;
                await eth.request({
                  method: "wallet_watchAsset",
                  params: {
                    type: "ERC20",
                    options: {
                      address: token.address,
                      symbol: token.symbol.slice(0, 11),
                      decimals: 18,
                    },
                  },
                });
              } catch {}
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-[#E2E4EA] text-[#0B0D12] font-semibold hover:bg-[#F3F4F6] transition whitespace-nowrap shrink-0"
          >
            + Wallet
          </button>
          <a
            href={`https://dexscreener.com/ink/${token.v4PoolId || token.pool}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold hover:bg-emerald-100 transition whitespace-nowrap shrink-0"
          >
            DexScreener <ExternalLink className="w-3.5 h-3.5" />
          </a>
          <a
            href={getExplorerUrl(selectedChainId, "address", token.address)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white border border-[#E2E4EA] text-[#0B0D12] font-semibold hover:bg-[#F3F4F6] transition whitespace-nowrap shrink-0"
          >
            Explorer <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>

      {/* Token Header Card */}
      <section className="swiss-card rounded-3xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <TokenAvatar symbol={token.symbol} imageURI={token.imageURI} size="lg" />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold text-[#0B0D12]">${token.symbol}</h1>
              {isOfficialToken(token.address) && <OfficialTokenBadge />}
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-700">
                <Lock className="w-3 h-3" />
                Permanent ticker
              </span>
              <span className="text-xs text-[#6B7280]">{token.name}</span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F8F9FA] border border-[#E6E7EC] text-xs text-[#525866]">
                <span>Anchored to</span>
                <StockBadge symbol={token.anchorSymbol} size="xs" showLabel />
              </div>
              <span className="px-2.5 py-1 rounded-full bg-[#F8F9FA] border border-[#E6E7EC] text-[11px] font-mono text-[#374151]">
                Fee {(token.tradeFeeBps / 100).toFixed(token.tradeFeeBps % 100 === 0 ? 0 : 1)}%
              </span>
              <span className="px-2.5 py-1 rounded-full bg-[#F8F9FA] border border-[#E6E7EC] text-[11px] font-mono text-[#374151]">
                Supply {formatCompact(token.totalSupply)}
              </span>
              {token.antiSnipe && (
                <span className="px-2.5 py-1 rounded-full bg-violet-50 border border-violet-200 text-[11px] font-semibold text-violet-700">
                  Anti-snipe
                </span>
              )}
              {Object.entries(parsedSocials).map(([k, url]) => (
                <a
                  key={k}
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                  className="px-2.5 py-1 rounded-full bg-white border border-[#E2E4EA] hover:border-[#0B0D12] text-[11px] font-semibold text-[#0B0D12] capitalize transition"
                >
                  {k} ↗
                </a>
              ))}
            </div>
            {token.description && (
              <p className="mt-2.5 text-xs sm:text-sm text-[#525866] leading-relaxed max-w-2xl">
                {token.description}
              </p>
            )}
          </div>
        </div>
        <div className="text-right">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">Market Cap</div>
          <div className="text-3xl font-bold font-mono text-[#0B0D12] mt-0.5">{displayHeadline}</div>
        </div>
      </section>

      {/* Live On-Chain Uniswap V4 Bonding Curve Progress */}
      {(() => {
        const curveTargetUsd = 69_000;
        const lowerAddr = token.address.toLowerCase();
        const KNOWN_GRADUATED = new Set<string>([
          "0xe7d95af2a587407fcefc732c8755c3a693bf37e6", // $MRDN bonded > $75.88K MCAP
        ]);
        const peakSwapUsd = swapLogs.reduce(
          (mx, s) =>
            s.tokenAmount > 0
              ? Math.max(mx, (s.anchorAmount / s.tokenAmount) * anchorPriceUsd * token.totalSupply)
              : mx,
          0
        );
        let storedGraduated = false;
        try {
          const list: string[] = JSON.parse(localStorage.getItem("meridian_graduated_v1") || "[]");
          storedGraduated = list.includes(lowerAddr);
          if (!storedGraduated && (token.fdvUsd >= curveTargetUsd || peakSwapUsd >= curveTargetUsd)) {
            localStorage.setItem("meridian_graduated_v1", JSON.stringify([...list, lowerAddr]));
            storedGraduated = true;
          }
        } catch {}

        const isGraduated =
          KNOWN_GRADUATED.has(lowerAddr) ||
          storedGraduated ||
          token.fdvUsd >= curveTargetUsd ||
          peakSwapUsd >= curveTargetUsd;

        const mcapPct = Math.min(100, Math.max(0, ((token.fdvUsd - 4000) / (curveTargetUsd - 4000)) * 100));
        const supplySoldPct =
          token.totalSupply > 0 && poolTokenBal > 0
            ? Math.min(100, Math.max(0, ((token.totalSupply - poolTokenBal) / token.totalSupply) * 100))
            : 0;
        const curvePct = isGraduated ? 100 : Math.min(100, Math.max(mcapPct, supplySoldPct));
        const poolLiqUsd = poolAnchorBal * anchorPriceUsd;
        return (
          <section className="swiss-card rounded-3xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                <span className="text-xs font-bold uppercase tracking-wider text-[#0B0D12]">
                  {isGraduated ? "Bonding Curve Complete" : "Bonding Curve Progress"}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[10px] font-semibold text-emerald-700">
                  {isGraduated ? "Bonded · Uniswap V4" : "Uniswap V4 · Live"}
                </span>
              </div>
              <div className="flex items-baseline gap-2 font-mono">
                <span className="text-lg font-bold text-emerald-700">
                  {curvePct.toFixed(1)}%
                </span>
                <span className="text-[11px] text-[#6B7280]">
                  {isGraduated ? "Graduated · LP Locked" : `target ${formatUsd(curveTargetUsd)} MCAP`}
                </span>
              </div>
            </div>

            <div className="h-2.5 w-full rounded-full bg-[#ECEEF2] overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-500 via-emerald-400 to-violet-600 transition-all duration-500"
                style={{ width: `${Math.max(2, curvePct)}%` }}
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1 text-xs">
              <div className="rounded-xl bg-[#F8F9FA] px-3 py-2">
                <div className="text-[10px] uppercase tracking-wider text-[#8A909E]">Anchor in Curve</div>
                <div className="font-mono font-semibold text-[#0B0D12] mt-0.5">
                  {poolAnchorBal.toFixed(4)} {pairTicker}
                  {poolLiqUsd > 0 ? ` (${formatUsd(poolLiqUsd)})` : ""}
                </div>
              </div>
              <div className="rounded-xl bg-[#F8F9FA] px-3 py-2">
                <div className="text-[10px] uppercase tracking-wider text-[#8A909E]">Remaining Supply</div>
                <div className="font-mono font-semibold text-[#0B0D12] mt-0.5">
                  {poolTokenBal > 0 ? formatCompact(poolTokenBal) : formatCompact(token.totalSupply)}{" "}
                  <span className="text-[#6B7280]">({(100 - supplySoldPct).toFixed(1)}%)</span>
                </div>
              </div>
              <div className="rounded-xl bg-[#F8F9FA] px-3 py-2">
                <div className="text-[10px] uppercase tracking-wider text-[#8A909E]">Opening MCAP</div>
                <div className="font-mono font-semibold text-[#0B0D12] mt-0.5">$4,000</div>
              </div>
              <div className="rounded-xl bg-[#F8F9FA] px-3 py-2">
                <div className="text-[10px] uppercase tracking-wider text-[#8A909E]">LP Status</div>
                <div className="font-semibold text-emerald-700 mt-0.5">Locked · DexScreener Live</div>
              </div>
            </div>
          </section>
        );
      })()}

      {/* Chart + Swap Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        {/* Live On-Chain TradingView Candlestick Chart */}
        <TokenChart
          symbol={token.symbol}
          anchorSymbol={token.anchorSymbol}
          pairTicker={pairTicker}
          anchorPriceUsd={anchorPriceUsd}
          totalSupply={token.totalSupply}
          currentSpotAnchor={token.spotPriceAnchor}
          createdAt={token.createdAt}
          volume24hUsd={swapLogs.reduce((acc, s) => acc + s.anchorAmount * anchorPriceUsd, 0)}
          tradeCount={swapLogs.length}
          swapLogs={swapLogs}
          poolAddress={token.v4PoolId || token.pool}
        />

        {/* Live On-Chain Swap */}
        <section className="lg:col-span-2 swiss-card rounded-3xl p-6 flex flex-col justify-between space-y-4">
          <div className="flex items-center justify-between">
            <div className="inline-flex p-1 rounded-full bg-[#F3F4F6]">
              <button
                type="button"
                onClick={() => setSide("buy")}
                className={`px-4 py-1.5 rounded-full text-xs font-semibold transition ${
                  side === "buy" ? "bg-[#059669] text-white" : "text-[#525866] hover:text-[#0B0D12]"
                }`}
              >
                Buy
              </button>
              <button
                type="button"
                onClick={() => setSide("sell")}
                className={`px-4 py-1.5 rounded-full text-xs font-semibold transition ${
                  side === "sell" ? "bg-[#DC2626] text-white" : "text-[#525866] hover:text-[#0B0D12]"
                }`}
              >
                Sell
              </button>
            </div>

            <a
              href={`https://explorer.inkonchain.com/token/${token.anchorToken}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline"
            >
              {pairTicker}
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>

          <div className="rounded-2xl bg-[#F8F9FA] border border-[#E6E7EC] p-4 space-y-2.5">
            <div className="flex items-center justify-between text-[11px] font-medium text-[#6B7280]">
              <span>Pay ({side === "buy" ? pairTicker : token.symbol})</span>
              <span className="font-mono">
                Bal: {(side === "buy" ? anchorBal : tokenBal).toFixed(4)}
              </span>
            </div>
            <input
              type="number"
              min="0"
              step="any"
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(",", "."))}
              placeholder="0.0"
              className="w-full bg-transparent text-2xl font-bold font-mono text-[#0B0D12] focus:outline-none"
            />
            <div className="flex items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-1">
                {[
                  ["25%", 0.25],
                  ["50%", 0.5],
                  ["MAX", 1],
                ].map(([lbl, pct]) => (
                  <button
                    key={lbl as string}
                    type="button"
                    onClick={() => setAmountPct(pct as number)}
                    className="px-2 py-0.5 rounded-md bg-white border border-[#E2E4EA] hover:border-[#0B0D12] text-[10px] font-semibold text-[#374151] transition"
                  >
                    {lbl as string}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1 text-[10px] text-[#6B7280]">
                <span>Slippage:</span>
                {[0.5, 1, 3].map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setSlippagePct(s)}
                    className={`px-1.5 py-0.5 rounded font-mono font-semibold ${
                      slippagePct === s ? "bg-[#0B0D12] text-white" : "hover:bg-black/5"
                    }`}
                  >
                    {s}%
                  </button>
                ))}
              </div>
            </div>
            <div className="pt-2.5 border-t border-[#E6E7EC] flex items-center justify-between text-xs text-[#6B7280]">
              <span>Estimated receive</span>
              <span className="font-mono font-semibold text-[#0B0D12]">
                {quoteOut > 0 ? formatCompact(quoteOut) : "0"}{" "}
                {side === "buy" ? token.symbol : pairTicker}
              </span>
            </div>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={handleSwap}
            className={`w-full py-3 rounded-full text-xs font-semibold transition disabled:opacity-50 flex items-center justify-center gap-2 ${
              side === "buy"
                ? "swiss-btn-emerald"
                : "bg-[#DC2626] hover:bg-[#B91C1C] text-white"
            }`}
          >
            {busy && <Loader2 className="w-4 h-4 animate-spin" />}
            {!isConnected
              ? "Connect Wallet"
              : busy
              ? "Confirming..."
              : side === "buy"
              ? `Buy $${token.symbol}`
              : `Sell $${token.symbol}`}
          </button>

          {txMsg && (
            <div className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2 flex items-center justify-between gap-2">
              <span>{txMsg}</span>
              {lastTxHash && (
                <a
                  href={getExplorerUrl(selectedChainId, "tx", lastTxHash)}
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold underline shrink-0"
                >
                  Tx ↗
                </a>
              )}
            </div>
          )}
          {txErr && (
            <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2 break-words">
              {txErr}
            </div>
          )}
        </section>
      </div>

      {/* On-Chain Activity: Buy/Sell History & Top Holders */}
      <section className="swiss-card rounded-3xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1 p-1 rounded-full bg-[#F3F4F6]">
            <button
              type="button"
              onClick={() => setActivityTab("trades")}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition ${
                activityTab === "trades"
                  ? "bg-[#0B0D12] text-white"
                  : "text-[#525866] hover:text-[#0B0D12]"
              }`}
            >
              Buy / Sell History ({swapLogs.length})
            </button>
            <button
              type="button"
              onClick={() => setActivityTab("holders")}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition ${
                activityTab === "holders"
                  ? "bg-[#0B0D12] text-white"
                  : "text-[#525866] hover:text-[#0B0D12]"
              }`}
            >
              Holders ({holders.length})
            </button>
          </div>
          <span className="text-[11px] font-mono text-[#6B7280]">Live on Ink Mainnet</span>
        </div>

        {activityTab === "trades" ? (
          swapLogs.length === 0 ? (
            <p className="text-xs text-[#6B7280]">No swaps yet on this pool. Execute the first trade above.</p>
          ) : (
            <>
              {/* Mobile-optimized trade list (zero horizontal cramping) */}
              <div className="sm:hidden divide-y divide-[#F0F1F4]">
                {[...swapLogs].reverse().slice(0, 25).map((s, idx) => (
                  <div key={`m-${s.txHash}-${idx}`} className="py-3 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-sans font-semibold ${
                            s.isBuy ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"
                          }`}
                        >
                          {s.isBuy ? "Buy" : "Sell"}
                        </span>
                        <span className="font-mono text-xs font-semibold text-[#0B0D12] tabular-nums">
                          {formatUsd(s.anchorAmount * anchorPriceUsd)}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 font-mono text-[11px] text-[#525866] tabular-nums shrink-0">
                        <span>{s.anchorAmount.toFixed(4)} {pairTicker}</span>
                        <span className="opacity-40">·</span>
                        <span className="text-[#0B0D12] font-medium">{formatCompact(s.tokenAmount)}</span>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <a
                        href={getExplorerUrl(selectedChainId, "address", s.trader)}
                        target="_blank"
                        rel="noreferrer"
                        className="font-mono text-[#6B7280] hover:text-[#0B0D12] hover:underline whitespace-nowrap"
                      >
                        <InkAddress address={s.trader} />
                      </a>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="text-[#6B7280] whitespace-nowrap">{formatAge(s.timestamp)}</span>
                        <a
                          href={getExplorerUrl(selectedChainId, "tx", s.txHash)}
                          target="_blank"
                          rel="noreferrer"
                          className="text-emerald-700 hover:underline font-semibold whitespace-nowrap"
                        >
                          View ↗
                        </a>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop / tablet structured table */}
              <div className="hidden sm:block overflow-x-auto -mx-2 px-2">
                <table className="w-full min-w-[600px] text-xs text-left">
                  <thead>
                    <tr className="text-[11px] text-[#6B7280] border-b border-[#F0F1F4]">
                      <th className="py-2 pr-3 font-medium whitespace-nowrap">Type</th>
                      <th className="py-2 px-3 font-medium text-right whitespace-nowrap">USD</th>
                      <th className="py-2 px-3 font-medium text-right whitespace-nowrap">{pairTicker}</th>
                      <th className="py-2 px-3 font-medium text-right whitespace-nowrap">${token.symbol}</th>
                      <th className="py-2 px-3 font-medium whitespace-nowrap">Trader</th>
                      <th className="py-2 px-3 font-medium whitespace-nowrap">Time</th>
                      <th className="py-2 pl-3 font-medium text-right whitespace-nowrap">Tx</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0F1F4] font-mono tabular-nums">
                    {[...swapLogs].reverse().slice(0, 25).map((s, idx) => (
                      <tr key={`${s.txHash}-${idx}`}>
                        <td className="py-2.5 pr-3 whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-sans font-semibold ${
                              s.isBuy ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"
                            }`}
                          >
                            {s.isBuy ? "Buy" : "Sell"}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right text-[#0B0D12] font-semibold whitespace-nowrap">
                          {formatUsd(s.anchorAmount * anchorPriceUsd)}
                        </td>
                        <td className="py-2.5 px-3 text-right text-[#0B0D12] whitespace-nowrap">
                          {s.anchorAmount.toFixed(4)}
                        </td>
                        <td className="py-2.5 px-3 text-right text-[#0B0D12] whitespace-nowrap">
                          {formatCompact(s.tokenAmount)}
                        </td>
                        <td className="py-2.5 px-3 text-[#525866] whitespace-nowrap">
                          <a
                            href={getExplorerUrl(selectedChainId, "address", s.trader)}
                            target="_blank"
                            rel="noreferrer"
                            className="hover:text-[#0B0D12] hover:underline"
                          >
                            <InkAddress address={s.trader} />
                          </a>
                        </td>
                        <td className="py-2.5 px-3 text-[#6B7280] font-sans text-[11px] whitespace-nowrap">
                          {formatAge(s.timestamp)}
                        </td>
                        <td className="py-2.5 pl-3 text-right whitespace-nowrap">
                          <a
                            href={getExplorerUrl(selectedChainId, "tx", s.txHash)}
                            target="_blank"
                            rel="noreferrer"
                            className="text-emerald-700 hover:underline font-sans font-semibold"
                          >
                            View ↗
                          </a>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )
        ) : holders.length === 0 ? (
          <p className="text-xs text-[#6B7280]">Loading holders from Ink Explorer...</p>
        ) : (
          <div className="overflow-x-auto -mx-2 px-2">
            <table className="w-full min-w-[420px] text-xs text-left">
              <thead>
                <tr className="text-[11px] text-[#6B7280] border-b border-[#F0F1F4]">
                  <th className="py-2 pr-2 font-medium w-8 whitespace-nowrap">#</th>
                  <th className="py-2 px-2 font-medium whitespace-nowrap">Holder</th>
                  <th className="py-2 px-2 font-medium text-right whitespace-nowrap">Balance</th>
                  <th className="py-2 pl-2 font-medium text-right w-32 whitespace-nowrap">Share</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F1F4] font-mono tabular-nums">
                {holders.slice(0, 25).map((h, idx) => (
                  <tr key={h.address}>
                    <td className="py-2.5 pr-2 text-[#6B7280] whitespace-nowrap">{idx + 1}</td>
                    <td className="py-2.5 px-2 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <a
                          href={getExplorerUrl(selectedChainId, "address", h.address)}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[#0B0D12] hover:text-emerald-700 hover:underline"
                        >
                          <InkAddress address={h.address} />
                        </a>
                        {h.tag && (
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-sans font-semibold ${
                              h.tag === "Pool"
                                ? "bg-violet-50 text-violet-700"
                                : h.tag === "Burned"
                                ? "bg-orange-50 text-orange-700"
                                : "bg-emerald-50 text-emerald-700"
                            }`}
                          >
                            {h.tag === "Pool" ? "Liquidity Pool" : h.tag === "Burned" ? "Burned" : "Creator"}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-2 text-right text-[#0B0D12] whitespace-nowrap">{formatCompact(h.balance)}</td>
                    <td className="py-2.5 pl-2 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2 justify-end">
                        <div className="w-12 sm:w-16 h-1.5 rounded-full bg-[#ECEEF2] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-emerald-600"
                            style={{ width: `${Math.min(100, Math.max(1, h.pct))}%` }}
                          />
                        </div>
                        <span className="text-[#0B0D12] w-12 text-right">
                          {h.pct < 0.01 && h.pct > 0 ? "<0.01%" : `${h.pct.toFixed(2)}%`}
                        </span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Fees, Burns & Contract Details */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <section className="swiss-card rounded-3xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#0B0D12]">Fee Cycle &amp; Burns</h2>
            <button
              type="button"
              disabled={cycling}
              onClick={handleCycleFees}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#0B0D12] hover:bg-[#1E222D] text-white text-xs font-semibold transition disabled:opacity-50"
            >
              {cycling ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
              Cycle fees
            </button>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-2xl bg-[#F8F9FA] p-3.5">
              <div className="text-[11px] text-[#6B7280] flex items-center gap-1">
                <Flame className="w-3 h-3 text-orange-500" /> Burned
              </div>
              <div className="mt-1 text-sm font-bold font-mono text-[#0B0D12]">
                {formatCompact(token.totalTokensBurned)}
              </div>
            </div>
            <div className="rounded-2xl bg-[#F8F9FA] p-3.5">
              <div className="text-[11px] text-[#6B7280]">Claimed</div>
              <div className="mt-1 text-sm font-bold font-mono text-[#0B0D12]">{formatUsd(token.claimedFeesUsd)}</div>
            </div>
            <div className="rounded-2xl bg-[#F8F9FA] p-3.5">
              <div className="text-[11px] text-[#6B7280]">Unclaimed</div>
              <div className="mt-1 text-sm font-bold font-mono text-emerald-700">
                {formatUsd(token.unclaimedFeesUsd)}
              </div>
            </div>
          </div>
        </section>

        <section className="swiss-card rounded-3xl p-6 space-y-3 text-xs">
          <h2 className="text-sm font-bold text-[#0B0D12]">On-Chain Contracts</h2>
          <p className="text-[#525866] leading-relaxed">{token.description || "Equity-anchored coin on Ink Mainnet."}</p>
          <div className="space-y-2 pt-2 border-t border-[#F0F1F4]">
            {[
              ["Token", token.address],
              [token.isV4 ? "V4 PoolManager" : "AMM Pool", token.pool],
              [`${pairTicker} Anchor`, token.anchorToken],
              ["Creator", token.creator],
            ].map(([label, addr]) => (
              <div key={label} className="flex items-center justify-between">
                <span className="text-[#6B7280]">{label}</span>
                <a
                  href={getExplorerUrl(selectedChainId, "address", addr)}
                  target="_blank"
                  rel="noreferrer"
                  className="font-mono text-[#0B0D12] hover:text-emerald-700 inline-flex items-center gap-1"
                >
                  {label === "Creator" ? <InkAddress address={addr} /> : shortAddr(addr)} <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            ))}
          </div>
        </section>
      </div>
      {shareCardOpen && (
        <ShareCardModal
          token={token}
          userBalance={tokenBal}
          onClose={() => setShareCardOpen(false)}
        />
      )}
    </main>
  );
}
