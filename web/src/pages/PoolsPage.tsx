import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Plus,
  Droplets,
  ExternalLink,
  Loader2,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Layers,
  Trash2,
  Coins,
  Search,
  X,
  ChevronDown,
  Flame,
  Zap,
  TrendingUp,
} from "lucide-react";
import { formatUnits, isAddress, parseUnits, type Address } from "viem";
import { useLaunchpadData } from "../hooks/useLaunchpadData";
import { useWallet } from "../context/WalletContext";
import { useLanguage } from "../context/LanguageContext";
import { ANCHOR_TOKEN_ABI } from "../config/abis";
import { getAnchorDecimals, getStockMeta } from "../config/stocks";
import { StockBadge, TokenAvatar, shortAddr } from "../components/Brand";
import { getChainById } from "../config/chains";
import { AllInkPoolsExplorer } from "../components/AllInkPoolsExplorer";

const UNISWAP_V3_FACTORY = "0x640887A9ba3A9C53Ed27D0F7e8246A4F933f3424" as Address;
const POSITION_MANAGER = "0xC0836E5B058BBE22ae2266e1AC488A1A0fD8DCE8" as Address;
const WETH_ADDR = "0x4200000000000000000000000000000000000006" as Address;
const MRDN_ADDR = "0xe7d95AF2A587407fCEfc732c8755c3A693bf37E6" as Address;
const ZERO_ADDR = "0x0000000000000000000000000000000000000000" as Address;
const MAX_UINT128 = (1n << 128n) - 1n;
const MAX_UINT256 = (1n << 256n) - 1n;

const FEE_TIERS = [
  { fee: 500, label: "0.05%", spacing: 10, minTick: -887270, maxTick: 887270, descEn: "Stable / bluechip", descZh: "稳定币 / 主流" },
  { fee: 3000, label: "0.3%", spacing: 60, minTick: -887220, maxTick: 887220, descEn: "Standard pairs", descZh: "标准交易对" },
  { fee: 10000, label: "1%", spacing: 200, minTick: -887200, maxTick: 887200, descEn: "Max V4 fee · High APR", descZh: "最高 1% 费率 · 高 APR" },
] as const;

const RANGE_PRESETS = [
  { pct: 5, tagEn: "Turbo", tagZh: "极速", mult: 41.5 },
  { pct: 10, tagEn: "Tight", tagZh: "紧密", mult: 21.5 },
  { pct: 25, tagEn: "Balanced", tagZh: "均衡", mult: 9.5 },
  { pct: 50, tagEn: "Wide", tagZh: "宽幅", mult: 5.4 },
] as const;

interface DexPoolStat {
  liquidityUsd: number;
  volume24hUsd: number;
  txns24h: number;
}

const V3_FACTORY_ABI = [
  {
    type: "function",
    name: "getPool",
    stateMutability: "view",
    inputs: [
      { name: "tokenA", type: "address" },
      { name: "tokenB", type: "address" },
      { name: "fee", type: "uint24" },
    ],
    outputs: [{ name: "pool", type: "address" }],
  },
] as const;

const V3_POOL_ABI = [
  {
    type: "function",
    name: "slot0",
    stateMutability: "view",
    inputs: [],
    outputs: [
      { name: "sqrtPriceX96", type: "uint160" },
      { name: "tick", type: "int24" },
      { name: "observationIndex", type: "uint16" },
      { name: "observationCardinality", type: "uint16" },
      { name: "observationCardinalityNext", type: "uint16" },
      { name: "feeProtocol", type: "uint8" },
      { name: "unlocked", type: "bool" },
    ],
  },
  {
    type: "function",
    name: "liquidity",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint128" }],
  },
] as const;

const NFPM_ABI = [
  {
    type: "function",
    name: "createAndInitializePoolIfNecessary",
    stateMutability: "payable",
    inputs: [
      { name: "token0", type: "address" },
      { name: "token1", type: "address" },
      { name: "fee", type: "uint24" },
      { name: "sqrtPriceX96", type: "uint160" },
    ],
    outputs: [{ name: "pool", type: "address" }],
  },
  {
    type: "function",
    name: "mint",
    stateMutability: "payable",
    inputs: [
      {
        name: "params",
        type: "tuple",
        components: [
          { name: "token0", type: "address" },
          { name: "token1", type: "address" },
          { name: "fee", type: "uint24" },
          { name: "tickLower", type: "int24" },
          { name: "tickUpper", type: "int24" },
          { name: "amount0Desired", type: "uint256" },
          { name: "amount1Desired", type: "uint256" },
          { name: "amount0Min", type: "uint256" },
          { name: "amount1Min", type: "uint256" },
          { name: "recipient", type: "address" },
          { name: "deadline", type: "uint256" },
        ],
      },
    ],
    outputs: [
      { name: "tokenId", type: "uint256" },
      { name: "liquidity", type: "uint128" },
      { name: "amount0", type: "uint256" },
      { name: "amount1", type: "uint256" },
    ],
  },
  {
    type: "function",
    name: "balanceOf",
    stateMutability: "view",
    inputs: [{ name: "owner", type: "address" }],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "tokenOfOwnerByIndex",
    stateMutability: "view",
    inputs: [
      { name: "owner", type: "address" },
      { name: "index", type: "uint256" },
    ],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "positions",
    stateMutability: "view",
    inputs: [{ name: "tokenId", type: "uint256" }],
    outputs: [
      { name: "nonce", type: "uint96" },
      { name: "operator", type: "address" },
      { name: "token0", type: "address" },
      { name: "token1", type: "address" },
      { name: "fee", type: "uint24" },
      { name: "tickLower", type: "int24" },
      { name: "tickUpper", type: "int24" },
      { name: "liquidity", type: "uint128" },
      { name: "feeGrowthInside0LastX128", type: "uint256" },
      { name: "feeGrowthInside1LastX128", type: "uint256" },
      { name: "tokensOwed0", type: "uint128" },
      { name: "tokensOwed1", type: "uint128" },
    ],
  },
  {
    type: "function",
    name: "collect",
    stateMutability: "payable",
    inputs: [
      {
        name: "params",
        type: "tuple",
        components: [
          { name: "tokenId", type: "uint256" },
          { name: "recipient", type: "address" },
          { name: "amount0Max", type: "uint128" },
          { name: "amount1Max", type: "uint128" },
        ],
      },
    ],
    outputs: [
      { name: "amount0", type: "uint256" },
      { name: "amount1", type: "uint256" },
    ],
  },
  {
    type: "function",
    name: "decreaseLiquidity",
    stateMutability: "payable",
    inputs: [
      {
        name: "params",
        type: "tuple",
        components: [
          { name: "tokenId", type: "uint256" },
          { name: "liquidity", type: "uint128" },
          { name: "amount0Min", type: "uint256" },
          { name: "amount1Min", type: "uint256" },
          { name: "deadline", type: "uint256" },
        ],
      },
    ],
    outputs: [
      { name: "amount0", type: "uint256" },
      { name: "amount1", type: "uint256" },
    ],
  },
] as const;

interface PoolToken {
  address: Address;
  symbol: string;
  displaySymbol: string;
  name: string;
  decimals: number;
  category: "stock" | "crypto" | "launchpad";
  isNativeEth?: boolean;
  imageURI?: string;
}

interface LpPosition {
  tokenId: bigint;
  token0: Address;
  token1: Address;
  symbol0: string;
  symbol1: string;
  decimals0: number;
  decimals1: number;
  fee: number;
  tickLower: number;
  tickUpper: number;
  liquidity: bigint;
  tokensOwed0: bigint;
  tokensOwed1: bigint;
}

function encodeSqrtPriceX96(price1Per0Human: number, dec0: number, dec1: number): bigint {
  const rawPrice = price1Per0Human * Math.pow(10, dec1 - dec0);
  if (!Number.isFinite(rawPrice) || rawPrice <= 0) return 1n << 96n;
  const sqrtVal = Math.sqrt(rawPrice);
  const scaled = BigInt(Math.max(1, Math.floor(sqrtVal * Math.pow(2, 48))));
  return scaled << 48n;
}

function sqrtPriceX96ToHumanPrice(sqrtPriceX96: bigint, dec0: number, dec1: number): number {
  const num = Number(sqrtPriceX96) / Math.pow(2, 96);
  return num * num * Math.pow(10, dec0 - dec1);
}

function fmtNum(n: number, maxFrac = 6): string {
  if (!Number.isFinite(n) || n === 0) return "0";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return n.toLocaleString("en-US", { maximumFractionDigits: 2 });
  if (n >= 1) return n.toFixed(Math.min(4, maxFrac)).replace(/0+$/, "").replace(/\.$/, "");
  return n.toPrecision(4).replace(/0+$/, "").replace(/\.$/, "");
}

function nearestTick(tick: number, spacing: number, minTick: number, maxTick: number): number {
  const snapped = Math.round(tick / spacing) * spacing;
  return Math.max(minTick, Math.min(maxTick, snapped));
}

function fmtUsd(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "$0";
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(2)}K`;
  if (n >= 1) return `$${n.toFixed(2)}`;
  return `$${n.toFixed(4)}`;
}

function fmtApr(apr: number): string {
  if (!Number.isFinite(apr) || apr <= 0) return "0.0%";
  if (apr >= 1000) return `${Math.round(apr).toLocaleString("en-US")}%`;
  if (apr >= 100) return `${apr.toFixed(0)}%`;
  return `${apr.toFixed(1)}%`;
}

function concentrationMultiplier(rangeMode: "full" | "custom", pct: number): number {
  if (rangeMode === "full") return 1;
  const f = 1 + Math.max(1, pct) / 100;
  const denom = 1 - 1 / Math.sqrt(f);
  if (denom <= 0) return 1;
  return Math.min(45, 1 / denom);
}

export function PoolsPage() {
  const { anchors, tokens } = useLaunchpadData();
  const {
    address: userAddress,
    isConnected,
    publicClient,
    walletClient,
    selectedChainId,
    chainId,
    switchChain,
    setShowConnectModal,
  } = useWallet();
  const { t } = useLanguage();
  const activeChain = getChainById(selectedChainId);

  const [tab, setTab] = useState<"all" | "add" | "top" | "positions">("all");
  const [customTokens, setCustomTokens] = useState<PoolToken[]>([]);
  const [dexStats, setDexStats] = useState<Record<string, DexPoolStat>>({});

  const allTokens = useMemo<PoolToken[]>(() => {
    const list: PoolToken[] = [];
    const seen = new Set<string>();
    for (const a of anchors) {
      const lower = a.address.toLowerCase();
      if (seen.has(lower)) continue;
      seen.add(lower);
      const isEth = lower === WETH_ADDR.toLowerCase();
      const meta = getStockMeta(a.symbol);
      list.push({
        address: a.address,
        symbol: a.symbol,
        displaySymbol: isEth ? "ETH" : a.xSymbol || meta.xSymbol || a.symbol,
        name: isEth ? "Ether (Ink)" : a.name,
        decimals: a.decimals ?? getAnchorDecimals(a.symbol),
        category: a.category ?? meta.category ?? "stock",
        isNativeEth: isEth,
      });
    }
    for (const tk of tokens) {
      const lower = tk.address.toLowerCase();
      if (seen.has(lower)) continue;
      seen.add(lower);
      list.push({
        address: tk.address,
        symbol: tk.symbol,
        displaySymbol: tk.symbol,
        name: tk.name,
        decimals: 18,
        category: "launchpad",
        imageURI: tk.imageURI,
      });
    }
    for (const ct of customTokens) {
      const lower = ct.address.toLowerCase();
      if (seen.has(lower)) continue;
      seen.add(lower);
      list.push(ct);
    }
    return list;
  }, [anchors, tokens, customTokens]);

  const [addrA, setAddrA] = useState<string>(WETH_ADDR);
  const [addrB, setAddrB] = useState<string>(MRDN_ADDR);
  const [feeTier, setFeeTier] = useState<number>(10000);
  const [rangeMode, setRangeMode] = useState<"full" | "custom">("custom");
  const [rangePct, setRangePct] = useState<number>(10);
  const [amountA, setAmountA] = useState<string>("");
  const [amountB, setAmountB] = useState<string>("");
  const [initPriceBPerA, setInitPriceBPerA] = useState<string>("");

  const [pickerSide, setPickerSide] = useState<"A" | "B" | null>(null);
  const [pickerSearch, setPickerSearch] = useState("");

  const [balA, setBalA] = useState<bigint>(0n);
  const [balB, setBalB] = useState<bigint>(0n);

  const [poolAddr, setPoolAddr] = useState<Address | null>(null);
  const [poolTick, setPoolTick] = useState<number | null>(null);
  const [poolPriceBPerA, setPoolPriceBPerA] = useState<number | null>(null);
  const [poolLoading, setPoolLoading] = useState(false);

  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [positions, setPositions] = useState<LpPosition[]>([]);
  const [loadingPos, setLoadingPos] = useState(false);
  const [posBusyId, setPosBusyId] = useState<string | null>(null);

  // V2 Pool Discovery filters & sort
  const [poolSearch, setPoolSearch] = useState("");
  const [poolAnchorFilter, setPoolAnchorFilter] = useState<"all" | "ETH" | "xStocks" | "USDC">("all");
  const [poolSort, setPoolSort] = useState<"apr" | "tvl" | "vol">("apr");

  const tokenA = useMemo(
    () => allTokens.find((x) => x.address.toLowerCase() === addrA.toLowerCase()) || allTokens[0],
    [allTokens, addrA]
  );
  const tokenB = useMemo(
    () => allTokens.find((x) => x.address.toLowerCase() === addrB.toLowerCase()) || allTokens[1],
    [allTokens, addrB]
  );

  const feeConfig = FEE_TIERS.find((f) => f.fee === feeTier) || FEE_TIERS[2];

  // Fetch live DexScreener TVL & 24h Volume for all MERIDIAN pools (non-blocking, 2.5s timeout)
  useEffect(() => {
    if (tokens.length === 0) return;
    let cancelled = false;
    const addrs = Array.from(new Set(tokens.map((tk) => tk.address))).slice(0, 30);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2800);
    fetch(`https://api.dexscreener.com/latest/dex/tokens/${addrs.join(",")}`, {
      signal: controller.signal,
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data?.pairs) return;
        const map: Record<string, DexPoolStat> = {};
        for (const p of data.pairs) {
          if (p.chainId !== "ink") continue;
          const liq = Number(p.liquidity?.usd || 0);
          const vol = Number(p.volume?.h24 || 0);
          const txns = Number(p.txns?.h24?.buys || 0) + Number(p.txns?.h24?.sells || 0);
          const stat: DexPoolStat = { liquidityUsd: liq, volume24hUsd: vol, txns24h: txns };
          if (p.pairAddress) {
            const pk = String(p.pairAddress).toLowerCase();
            if (!map[pk] || vol > map[pk].volume24hUsd) map[pk] = stat;
          }
          if (p.baseToken?.address) {
            const bk = String(p.baseToken.address).toLowerCase();
            if (!map[bk] || vol > map[bk].volume24hUsd) map[bk] = stat;
          }
        }
        setDexStats(map);
      })
      .catch(() => {})
      .finally(() => clearTimeout(timer));
    return () => {
      cancelled = true;
      clearTimeout(timer);
      controller.abort();
    };
  }, [tokens]);

  // Top Yielding Pools ranking (Meteora / Raydium CLMM style)
  const topYieldPools = useMemo(() => {
    return tokens
      .map((tk) => {
        const ds = dexStats[tk.pool.toLowerCase()] || dexStats[tk.address.toLowerCase()];
        const vol24h = Math.max(tk.volume24hUsd || 0, ds?.volume24hUsd || 0);
        const tvlUsd = ds?.liquidityUsd && ds.liquidityUsd > 0 ? ds.liquidityUsd : Math.max(tk.fdvUsd * 0.25, 0);
        const feeRate = 0.01; // MERIDIAN V4 launch pools use 1% max fee tier
        const fees24h = vol24h * feeRate;
        const baseApr = tvlUsd > 100 ? ((fees24h * 365) / tvlUsd) * 100 : 0;
        const tightApr = Math.min(baseApr * 21.5, 9999);
        const turboApr = Math.min(baseApr * 41.5, 9999);
        const anchorDisp = tk.anchorToken.toLowerCase() === WETH_ADDR.toLowerCase() ? "ETH" : tk.anchorSymbol;
        return {
          token: tk,
          anchorDisp,
          vol24h,
          tvlUsd,
          fees24h,
          baseApr,
          tightApr,
          turboApr,
          txns24h: ds?.txns24h || tk.tradeCount || 0,
        };
      })
      .filter((p) => p.tvlUsd > 0 || p.vol24h > 0)
      .sort((a, b) => b.baseApr - a.baseApr || b.vol24h - a.vol24h || b.tvlUsd - a.tvlUsd);
  }, [tokens, dexStats]);

  const poolSummary = useMemo(() => {
    const totalTvl = topYieldPools.reduce((s, p) => s + p.tvlUsd, 0);
    const totalVol = topYieldPools.reduce((s, p) => s + p.vol24h, 0);
    const bestTightApr = topYieldPools.reduce((m, p) => Math.max(m, p.tightApr), 0);
    return { totalTvl, totalVol, bestTightApr, count: topYieldPools.length };
  }, [topYieldPools]);

  const filteredTopPools = useMemo(() => {
    const q = poolSearch.trim().toLowerCase();
    return topYieldPools
      .filter((p) => {
        if (poolAnchorFilter === "ETH" && p.anchorDisp !== "ETH") return false;
        if (poolAnchorFilter === "USDC" && p.anchorDisp !== "USDC") return false;
        if (poolAnchorFilter === "xStocks") {
          const sym = p.anchorDisp.toUpperCase();
          if (sym === "ETH" || sym === "USDC" || sym === "USDT0" || sym === "KBTC" || sym === "WEETH") return false;
        }
        if (q) {
          return (
            p.token.symbol.toLowerCase().includes(q) ||
            p.token.name.toLowerCase().includes(q) ||
            p.anchorDisp.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => {
        if (poolSort === "tvl") return b.tvlUsd - a.tvlUsd;
        if (poolSort === "vol") return b.vol24h - a.vol24h;
        return b.baseApr - a.baseApr || b.vol24h - a.vol24h;
      });
  }, [topYieldPools, poolSearch, poolAnchorFilter, poolSort]);

  // Live Est. APR & range bounds for the currently selected pair
  const selectedPoolYield = useMemo(() => {
    const lowerA = addrA.toLowerCase();
    const lowerB = addrB.toLowerCase();
    const matched = tokens.find(
      (tk) =>
        (tk.address.toLowerCase() === lowerA && tk.anchorToken.toLowerCase() === lowerB) ||
        (tk.address.toLowerCase() === lowerB && tk.anchorToken.toLowerCase() === lowerA)
    );
    const ds =
      (poolAddr ? dexStats[poolAddr.toLowerCase()] : undefined) ||
      (matched ? dexStats[matched.pool.toLowerCase()] || dexStats[matched.address.toLowerCase()] : undefined);
    const vol24h = Math.max(matched?.volume24hUsd || 0, ds?.volume24hUsd || 0);
    const tvlUsd = ds?.liquidityUsd && ds.liquidityUsd > 0 ? ds.liquidityUsd : matched ? matched.fdvUsd * 0.25 : 0;
    const feeRate = feeTier / 1_000_000;
    const fees24h = vol24h * feeRate;
    const baseApr = tvlUsd > 100 ? ((fees24h * 365) / tvlUsd) * 100 : 0;
    const mult = concentrationMultiplier(rangeMode, rangePct);
    const estApr = Math.min(baseApr * mult, 9999);
    const minPrice =
      poolPriceBPerA && rangeMode === "custom" ? poolPriceBPerA / (1 + rangePct / 100) : null;
    const maxPrice =
      poolPriceBPerA && rangeMode === "custom" ? poolPriceBPerA * (1 + rangePct / 100) : null;
    return { vol24h, tvlUsd, fees24h, baseApr, mult, estApr, minPrice, maxPrice };
  }, [addrA, addrB, tokens, poolAddr, dexStats, feeTier, rangeMode, rangePct, poolPriceBPerA]);

  const handleSelectTopPool = (anchorAddr: Address, tokenAddr: Address, presetPct = 10) => {
    setAddrA(anchorAddr);
    setAddrB(tokenAddr);
    setFeeTier(10000);
    setRangeMode("custom");
    setRangePct(presetPct);
    setAmountA("");
    setAmountB("");
    setTab("add");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSelectEcosystemPool = (
    baseAddr: Address,
    quoteAddr: Address,
    baseSym: string,
    quoteSym: string
  ) => {
    setCustomTokens((prev) => {
      const next = [...prev];
      const ensure = (address: Address, sym: string) => {
        if (allTokens.some((t) => t.address.toLowerCase() === address.toLowerCase())) return;
        if (next.some((t) => t.address.toLowerCase() === address.toLowerCase())) return;
        const isEth = address.toLowerCase() === WETH_ADDR.toLowerCase();
        const decimals = ["USDC", "USDC.E", "USDT", "USD₮0", "USDT0"].includes(sym.toUpperCase())
          ? 6
          : ["KBTC", "WBTC"].includes(sym.toUpperCase())
          ? 8
          : 18;
        next.push({
          address,
          symbol: sym,
          displaySymbol: isEth ? "ETH" : sym,
          name: sym,
          decimals,
          category: "crypto",
          isNativeEth: isEth,
        });
      };
      ensure(baseAddr, baseSym);
      ensure(quoteAddr, quoteSym);
      return next;
    });
    setAddrA(quoteAddr);
    setAddrB(baseAddr);
    setAmountA("");
    setAmountB("");
    setTab("add");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // Fetch balances
  const loadBalances = useCallback(async () => {
    if (!userAddress || !tokenA || !tokenB) {
      setBalA(0n);
      setBalB(0n);
      return;
    }
    try {
      const readOne = async (tk: PoolToken) => {
        if (tk.isNativeEth) return publicClient.getBalance({ address: userAddress });
        return (await publicClient.readContract({
          address: tk.address,
          abi: ANCHOR_TOKEN_ABI,
          functionName: "balanceOf",
          args: [userAddress],
        })) as bigint;
      };
      const [a, b] = await Promise.all([readOne(tokenA), readOne(tokenB)]);
      setBalA(a);
      setBalB(b);
    } catch {
      setBalA(0n);
      setBalB(0n);
    }
  }, [publicClient, userAddress, tokenA, tokenB]);

  useEffect(() => {
    loadBalances();
  }, [loadBalances]);

  // Fetch pool state
  const loadPool = useCallback(async () => {
    if (!tokenA || !tokenB || tokenA.address.toLowerCase() === tokenB.address.toLowerCase()) {
      setPoolAddr(null);
      setPoolTick(null);
      setPoolPriceBPerA(null);
      return;
    }
    setPoolLoading(true);
    try {
      const aIs0 = BigInt(tokenA.address) < BigInt(tokenB.address);
      const t0 = aIs0 ? tokenA : tokenB;
      const t1 = aIs0 ? tokenB : tokenA;
      const pool = (await publicClient.readContract({
        address: UNISWAP_V3_FACTORY,
        abi: V3_FACTORY_ABI,
        functionName: "getPool",
        args: [t0.address, t1.address, feeTier],
      })) as Address;
      if (!pool || pool.toLowerCase() === ZERO_ADDR) {
        setPoolAddr(null);
        setPoolTick(null);
        setPoolPriceBPerA(null);
      } else {
        setPoolAddr(pool);
        const slot0 = (await publicClient.readContract({
          address: pool,
          abi: V3_POOL_ABI,
          functionName: "slot0",
        })) as readonly [bigint, number, number, number, number, number, boolean];
        const sqrtPriceX96 = slot0[0];
        const tick = Number(slot0[1]);
        if (sqrtPriceX96 > 0n) {
          const price1Per0 = sqrtPriceX96ToHumanPrice(sqrtPriceX96, t0.decimals, t1.decimals);
          const priceBPerA = aIs0 ? price1Per0 : price1Per0 > 0 ? 1 / price1Per0 : 0;
          setPoolTick(tick);
          setPoolPriceBPerA(priceBPerA);
        } else {
          setPoolTick(null);
          setPoolPriceBPerA(null);
        }
      }
    } catch {
      setPoolAddr(null);
      setPoolTick(null);
      setPoolPriceBPerA(null);
    } finally {
      setPoolLoading(false);
    }
  }, [publicClient, tokenA, tokenB, feeTier]);

  useEffect(() => {
    loadPool();
  }, [loadPool]);

  // Auto-sync amounts based on active spot price (or initial price)
  const effectivePriceBPerA = poolPriceBPerA || (Number(initPriceBPerA) > 0 ? Number(initPriceBPerA) : null);

  const handleAmountAChange = (val: string) => {
    setAmountA(val);
    const num = Number(val);
    if (effectivePriceBPerA && Number.isFinite(num) && num > 0) {
      setAmountB(fmtNum(num * effectivePriceBPerA, 6).replace(/,/g, ""));
    } else if (!val) {
      setAmountB("");
    }
  };

  const handleAmountBChange = (val: string) => {
    setAmountB(val);
    const num = Number(val);
    if (effectivePriceBPerA && Number.isFinite(num) && num > 0) {
      setAmountA(fmtNum(num / effectivePriceBPerA, 6).replace(/,/g, ""));
    } else if (!val) {
      setAmountA("");
    }
  };

  // Load user's Uniswap V4 LP positions
  const loadPositions = useCallback(async () => {
    if (!userAddress) {
      setPositions([]);
      return;
    }
    setLoadingPos(true);
    try {
      const countBig = (await publicClient.readContract({
        address: POSITION_MANAGER,
        abi: NFPM_ABI,
        functionName: "balanceOf",
        args: [userAddress],
      })) as bigint;
      const count = Math.min(Number(countBig), 25);
      if (count === 0) {
        setPositions([]);
        return;
      }
      const idResults = await Promise.all(
        Array.from({ length: count }, (_, i) =>
          publicClient
            .readContract({
              address: POSITION_MANAGER,
              abi: NFPM_ABI,
              functionName: "tokenOfOwnerByIndex",
              args: [userAddress, BigInt(i)],
            })
            .catch(() => null)
        )
      );
      const tokenIds = idResults.filter((x): x is bigint => typeof x === "bigint");

      const posRes = await Promise.all(
        tokenIds.map((id) =>
          publicClient
            .readContract({
              address: POSITION_MANAGER,
              abi: NFPM_ABI,
              functionName: "positions",
              args: [id],
            })
            .then((result) => ({ status: "success" as const, result }))
            .catch(() => ({ status: "failure" as const, result: null }))
        )
      );

      const metaMap = new Map<string, { symbol: string; decimals: number }>();
      for (const tk of allTokens) {
        metaMap.set(tk.address.toLowerCase(), { symbol: tk.displaySymbol, decimals: tk.decimals });
      }

      const list: LpPosition[] = [];
      for (let i = 0; i < tokenIds.length; i++) {
        const r = posRes[i];
        if (!r || r.status !== "success") continue;
        const p = r.result as readonly [
          bigint,
          Address,
          Address,
          Address,
          number,
          number,
          number,
          bigint,
          bigint,
          bigint,
          bigint,
          bigint,
        ];
        const liq = p[7];
        const owed0 = p[10];
        const owed1 = p[11];
        if (liq === 0n && owed0 === 0n && owed1 === 0n) continue;
        const m0 = metaMap.get(p[2].toLowerCase()) || { symbol: shortAddr(p[2]), decimals: 18 };
        const m1 = metaMap.get(p[3].toLowerCase()) || { symbol: shortAddr(p[3]), decimals: 18 };
        list.push({
          tokenId: tokenIds[i],
          token0: p[2],
          token1: p[3],
          symbol0: m0.symbol,
          symbol1: m1.symbol,
          decimals0: m0.decimals,
          decimals1: m1.decimals,
          fee: Number(p[4]),
          tickLower: Number(p[5]),
          tickUpper: Number(p[6]),
          liquidity: liq,
          tokensOwed0: owed0,
          tokensOwed1: owed1,
        });
      }
      setPositions(list.reverse());
    } catch {
      setPositions([]);
    } finally {
      setLoadingPos(false);
    }
  }, [publicClient, userAddress, allTokens]);

  useEffect(() => {
    if (userAddress) loadPositions();
  }, [userAddress, tab, loadPositions]);

  // Import custom ERC-20 token in picker
  const handleImportCustom = async (addr: string) => {
    if (!isAddress(addr)) return;
    try {
      const [sym, nm, dec] = await Promise.all([
        publicClient.readContract({ address: addr as Address, abi: ANCHOR_TOKEN_ABI, functionName: "symbol" }),
        publicClient.readContract({ address: addr as Address, abi: ANCHOR_TOKEN_ABI, functionName: "name" }),
        publicClient.readContract({ address: addr as Address, abi: ANCHOR_TOKEN_ABI, functionName: "decimals" }),
      ]);
      const next: PoolToken = {
        address: addr as Address,
        symbol: String(sym),
        displaySymbol: String(sym),
        name: String(nm),
        decimals: Number(dec),
        category: "launchpad",
      };
      setCustomTokens((prev) => [...prev, next]);
      if (pickerSide === "A") setAddrA(next.address);
      if (pickerSide === "B") setAddrB(next.address);
      setPickerSide(null);
      setPickerSearch("");
    } catch {
      setErrorMsg(t("Could not read ERC-20 contract at that address.", "无法读取该地址的 ERC-20 代币信息。"));
    }
  };

  // Submit Add Liquidity
  const handleAddLiquidity = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    setTxHash(null);

    if (!isConnected || !userAddress) {
      setShowConnectModal(true);
      return;
    }
    if (!tokenA || !tokenB || tokenA.address.toLowerCase() === tokenB.address.toLowerCase()) {
      setErrorMsg(t("Select two different tokens.", "请选择两种不同的代币。"));
      return;
    }
    const amtANum = Number(amountA);
    const amtBNum = Number(amountB);
    if ((!amtANum || amtANum <= 0) && (!amtBNum || amtBNum <= 0)) {
      setErrorMsg(t("Enter deposit amounts.", "请输入注入数量。"));
      return;
    }
    if (!poolAddr && (!initPriceBPerA || Number(initPriceBPerA) <= 0)) {
      setErrorMsg(t("This pool doesn't exist yet — enter an initial price first.", "该池子尚未创建，请先输入初始价格。"));
      return;
    }

    setBusy(true);
    try {
      if (chainId !== selectedChainId) await switchChain(selectedChainId);
      if (!walletClient) throw new Error("Wallet client not ready");

      const aIs0 = BigInt(tokenA.address) < BigInt(tokenB.address);
      const t0 = aIs0 ? tokenA : tokenB;
      const t1 = aIs0 ? tokenB : tokenA;
      const amt0Desired = parseUnits(aIs0 ? amountA || "0" : amountB || "0", t0.decimals);
      const amt1Desired = parseUnits(aIs0 ? amountB || "0" : amountA || "0", t1.decimals);

      // Step 1: Create & initialize pool if needed
      if (!poolAddr) {
        setStatusMsg(t("Initializing Uniswap V4 pool…", "正在初始化 Uniswap V4 资金池…"));
        const pBPerA = Number(initPriceBPerA);
        const p1Per0 = aIs0 ? pBPerA : 1 / pBPerA;
        const sqrtPriceX96 = encodeSqrtPriceX96(p1Per0, t0.decimals, t1.decimals);
        const initHash = await walletClient.writeContract({
          address: POSITION_MANAGER,
          abi: NFPM_ABI,
          functionName: "createAndInitializePoolIfNecessary",
          args: [t0.address, t1.address, feeTier, sqrtPriceX96],
          account: userAddress,
          chain: walletClient.chain,
        });
        await publicClient.waitForTransactionReceipt({ hash: initHash });
      }

      // Step 2: Approve non-ETH tokens
      const ensureApprove = async (tk: PoolToken, needed: bigint) => {
        if (tk.isNativeEth || needed <= 0n) return;
        const cur = (await publicClient.readContract({
          address: tk.address,
          abi: ANCHOR_TOKEN_ABI,
          functionName: "allowance",
          args: [userAddress, POSITION_MANAGER],
        })) as bigint;
        if (cur < needed) {
          setStatusMsg(t(`Approving ${tk.displaySymbol}…`, `正在授权 ${tk.displaySymbol}…`));
          const ah = await walletClient.writeContract({
            address: tk.address,
            abi: ANCHOR_TOKEN_ABI,
            functionName: "approve",
            args: [POSITION_MANAGER, MAX_UINT256],
            account: userAddress,
            chain: walletClient.chain,
          });
          await publicClient.waitForTransactionReceipt({ hash: ah });
        }
      };

      await ensureApprove(t0, amt0Desired);
      await ensureApprove(t1, amt1Desired);

      // Step 3: Compute ticks
      let tickLower: number = feeConfig.minTick;
      let tickUpper: number = feeConfig.maxTick;
      if (rangeMode === "custom" && poolTick !== null) {
        const factor = 1 + rangePct / 100;
        const deltaTicks = Math.round(Math.log(factor) / Math.log(1.0001));
        tickLower = nearestTick(poolTick - deltaTicks, feeConfig.spacing, feeConfig.minTick, feeConfig.maxTick);
        tickUpper = nearestTick(poolTick + deltaTicks, feeConfig.spacing, feeConfig.minTick, feeConfig.maxTick);
        if (tickLower >= tickUpper) {
          tickLower = feeConfig.minTick;
          tickUpper = feeConfig.maxTick;
        }
      }

      // Native ETH value if either token is native ETH
      const ethValue = t0.isNativeEth ? amt0Desired : t1.isNativeEth ? amt1Desired : 0n;
      const deadline = BigInt(Math.floor(Date.now() / 1000) + 1200);

      setStatusMsg(t("Adding liquidity on Uniswap V4…", "正在向 Uniswap V4 注入流动性…"));
      const mintHash = await walletClient.writeContract({
        address: POSITION_MANAGER,
        abi: NFPM_ABI,
        functionName: "mint",
        args: [
          {
            token0: t0.address,
            token1: t1.address,
            fee: feeTier,
            tickLower,
            tickUpper,
            amount0Desired: amt0Desired,
            amount1Desired: amt1Desired,
            amount0Min: 0n,
            amount1Min: 0n,
            recipient: userAddress,
            deadline,
          },
        ],
        value: ethValue,
        account: userAddress,
        chain: walletClient.chain,
      });
      await publicClient.waitForTransactionReceipt({ hash: mintHash });

      setTxHash(mintHash);
      setStatusMsg(t("Liquidity position minted on Ink!", "流动性头寸已在 Ink 主网铸造成功！"));
      setAmountA("");
      setAmountB("");
      await Promise.all([loadBalances(), loadPool(), loadPositions()]);
    } catch (e: any) {
      setErrorMsg(e?.shortMessage || e?.message || t("Add liquidity failed", "添加流动性失败"));
    } finally {
      setBusy(false);
    }
  };

  // Collect fees on a position
  const handleCollect = async (pos: LpPosition) => {
    if (!walletClient || !userAddress) return;
    setPosBusyId(`collect-${pos.tokenId}`);
    setErrorMsg(null);
    try {
      if (chainId !== selectedChainId) await switchChain(selectedChainId);
      const h = await walletClient.writeContract({
        address: POSITION_MANAGER,
        abi: NFPM_ABI,
        functionName: "collect",
        args: [
          {
            tokenId: pos.tokenId,
            recipient: userAddress,
            amount0Max: MAX_UINT128,
            amount1Max: MAX_UINT128,
          },
        ],
        account: userAddress,
        chain: walletClient.chain,
      });
      await publicClient.waitForTransactionReceipt({ hash: h });
      setStatusMsg(t(`Fees collected for LP #${pos.tokenId}`, `已领取 LP #${pos.tokenId} 手续费`));
      await loadPositions();
    } catch (e: any) {
      setErrorMsg(e?.shortMessage || e?.message || "Collect failed");
    } finally {
      setPosBusyId(null);
    }
  };

  // Remove liquidity (50% or 100%) + collect
  const handleRemove = async (pos: LpPosition, pct: number) => {
    if (!walletClient || !userAddress || pos.liquidity === 0n) return;
    setPosBusyId(`rm-${pos.tokenId}-${pct}`);
    setErrorMsg(null);
    try {
      if (chainId !== selectedChainId) await switchChain(selectedChainId);
      const liqToRemove = pct >= 100 ? pos.liquidity : (pos.liquidity * BigInt(pct)) / 100n;
      const deadline = BigInt(Math.floor(Date.now() / 1000) + 1200);
      const h1 = await walletClient.writeContract({
        address: POSITION_MANAGER,
        abi: NFPM_ABI,
        functionName: "decreaseLiquidity",
        args: [
          {
            tokenId: pos.tokenId,
            liquidity: liqToRemove,
            amount0Min: 0n,
            amount1Min: 0n,
            deadline,
          },
        ],
        account: userAddress,
        chain: walletClient.chain,
      });
      await publicClient.waitForTransactionReceipt({ hash: h1 });

      const h2 = await walletClient.writeContract({
        address: POSITION_MANAGER,
        abi: NFPM_ABI,
        functionName: "collect",
        args: [
          {
            tokenId: pos.tokenId,
            recipient: userAddress,
            amount0Max: MAX_UINT128,
            amount1Max: MAX_UINT128,
          },
        ],
        account: userAddress,
        chain: walletClient.chain,
      });
      await publicClient.waitForTransactionReceipt({ hash: h2 });
      setStatusMsg(t(`Removed ${pct}% liquidity from LP #${pos.tokenId}`, `已从 LP #${pos.tokenId} 移除 ${pct}% 流动性`));
      await Promise.all([loadPositions(), loadBalances()]);
    } catch (e: any) {
      setErrorMsg(e?.shortMessage || e?.message || "Remove failed");
    } finally {
      setPosBusyId(null);
    }
  };

  const filteredPickerTokens = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    if (!q) return allTokens;
    return allTokens.filter(
      (tk) =>
        tk.displaySymbol.toLowerCase().includes(q) ||
        tk.name.toLowerCase().includes(q) ||
        tk.address.toLowerCase().includes(q)
    );
  }, [allTokens, pickerSearch]);

  const balAHuman = tokenA ? Number(formatUnits(balA, tokenA.decimals)) : 0;
  const balBHuman = tokenB ? Number(formatUnits(balB, tokenB.decimals)) : 0;

  return (
    <main className="w-full max-w-5xl mx-auto px-4 sm:px-6 pt-10 sm:pt-14 pb-20 space-y-8">
      {/* MERIDIAN V2 Banknote Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-sm bg-[#0B3B2C] text-[#F2F6F3] text-[10px] font-mono font-bold uppercase tracking-wider">
            <Droplets className="w-3 h-3 text-emerald-300" />
            {t("Series V2 · Uniswap V4 CLMM · Ink Mainnet", "V2 纪元 · Uniswap V4 集中流动性 · Ink 主网")}
          </div>
          <h1 className="font-serif text-4xl sm:text-5xl tracking-tight text-[#0B3B2C]">
            {t("Liquidity Pools", "流动性资金池")}
          </h1>
          <p className="text-sm text-[#3D5A4E] max-w-xl">
            {t(
              "Explore every live liquidity pool across the entire Ink Mainnet ecosystem (Uniswap V4, Velodrome, Calamari, xStocks & MERIDIAN) — swap or provide concentrated liquidity in one click.",
              "浏览 Ink 主网全生态实时流动性资金池（Uniswap V4、Velodrome、Calamari、xStocks 与 MERIDIAN），一键兑换或提供集中流动性。"
            )}
          </p>
        </div>
        <a
          href={`${activeChain.blockExplorers.default.url}/address/${POSITION_MANAGER}`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white/90 border border-[#CDDBD3] text-xs font-mono text-[#3D5A4E] hover:text-[#0B3B2C] hover:border-[#0B3B2C] self-start sm:self-end shrink-0 transition"
        >
          NFPM {shortAddr(POSITION_MANAGER)}
          <ExternalLink className="w-3 h-3" />
        </a>
      </div>

      {/* V2 Banknote 4-Column Pool Ledger KPI Strip */}
      <dl className="grid grid-cols-2 sm:grid-cols-4 gap-x-6 gap-y-4">
        <div className="border-t border-[#B8CEC1] pt-3">
          <dt className="text-[11px] font-mono uppercase tracking-wider text-[#3D5A4E]">{t("Pool TVL", "池子总 TVL")}</dt>
          <dd className="mt-1 text-xl sm:text-2xl font-bold font-mono text-[#0B3B2C] tabular-nums">
            {fmtUsd(poolSummary.totalTvl)}
          </dd>
        </div>
        <div className="border-t border-[#B8CEC1] pt-3">
          <dt className="text-[11px] font-mono uppercase tracking-wider text-[#3D5A4E]">{t("24h Pool Volume", "24h 池成交量")}</dt>
          <dd className="mt-1 text-xl sm:text-2xl font-bold font-mono text-[#0B3B2C] tabular-nums">
            {fmtUsd(poolSummary.totalVol)}
          </dd>
        </div>
        <div className="border-t border-[#B8CEC1] pt-3">
          <dt className="text-[11px] font-mono uppercase tracking-wider text-[#3D5A4E]">{t("Top Est. ±10% APR", "最高估算 ±10% APR")}</dt>
          <dd className="mt-1 text-xl sm:text-2xl font-bold font-mono text-[#0F5C43] tabular-nums">
            {fmtApr(poolSummary.bestTightApr)}
          </dd>
          <dd className="text-[10px] font-mono text-[#3D5A4E]">{t("Est. from 24h fees · variable", "基于 24h 手续费估算 · 浮动")}</dd>
        </div>
        <div className="border-t border-[#B8CEC1] pt-3">
          <dt className="text-[11px] font-mono uppercase tracking-wider text-[#3D5A4E]">{t("Active V4 Pools", "活跃 V4 池")}</dt>
          <dd className="mt-1 text-xl sm:text-2xl font-bold font-mono text-[#0B3B2C] tabular-nums">
            {poolSummary.count}
          </dd>
        </div>
      </dl>

      {/* Mode Tabs */}
      <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-white/90 border border-[#CDDBD3] shadow-2xs">
        <button
          type="button"
          onClick={() => setTab("all")}
          className={`px-3.5 sm:px-4 py-1.5 rounded-md text-xs font-semibold transition inline-flex items-center gap-1.5 ${
            tab === "all" ? "bg-[#0B3B2C] text-[#F2F6F3]" : "text-[#3D5A4E] hover:text-[#0B3B2C]"
          }`}
        >
          <Droplets className="w-3.5 h-3.5 text-emerald-500" />
          {t("All Ink Pools", "全部 Ink 资金池")}
        </button>
        <button
          type="button"
          onClick={() => setTab("add")}
          className={`px-3.5 sm:px-4 py-1.5 rounded-md text-xs font-semibold transition inline-flex items-center gap-1.5 ${
            tab === "add" ? "bg-[#0B3B2C] text-[#F2F6F3]" : "text-[#3D5A4E] hover:text-[#0B3B2C]"
          }`}
        >
          <Plus className="w-3.5 h-3.5" />
          {t("Add LP", "添加流动性")}
        </button>
        <button
          type="button"
          onClick={() => setTab("top")}
          className={`px-3.5 sm:px-4 py-1.5 rounded-md text-xs font-semibold transition inline-flex items-center gap-1.5 ${
            tab === "top" ? "bg-[#0B3B2C] text-[#F2F6F3]" : "text-[#3D5A4E] hover:text-[#0B3B2C]"
          }`}
        >
          <Flame className="w-3.5 h-3.5 text-emerald-500" />
          {t("MERIDIAN Yield", "MERIDIAN 高收益池")}
          {topYieldPools.length > 0 && (
            <span className={`px-1.5 py-0.2 rounded-sm text-[10px] font-mono ${tab === "top" ? "bg-white/20 text-white" : "bg-emerald-500/15 text-[#0B3B2C]"}`}>
              {topYieldPools.length}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setTab("positions")}
          className={`px-3.5 sm:px-4 py-1.5 rounded-md text-xs font-semibold transition inline-flex items-center gap-1.5 ${
            tab === "positions" ? "bg-[#0B3B2C] text-[#F2F6F3]" : "text-[#3D5A4E] hover:text-[#0B3B2C]"
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          {t("My LP Positions", "我的 LP 头寸")}
          {positions.length > 0 && (
            <span className="px-1.5 py-0.2 rounded-sm bg-emerald-500/20 text-[#0B3B2C] text-[10px] font-mono">
              {positions.length}
            </span>
          )}
        </button>
      </div>

      {tab === "all" ? (
        <AllInkPoolsExplorer onSelectForAddLp={handleSelectEcosystemPool} />
      ) : tab === "top" ? (
        /* Top Yielding Pools Tab (Deepen / Banknote V2 Discovery Table) */
        <section className="banknote-card rounded-xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <h2 className="font-serif text-xl sm:text-2xl text-[#0B3B2C] inline-flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-[#0F5C43]" />
                {t("Pool Discovery · 1% V4 Fee Tier", "资金池发现 · 1% V4 费率")}
              </h2>
              <p className="text-xs text-[#3D5A4E] mt-0.5">
                {t(
                  "Estimated APR derived from 24h on-chain volume × 1% fee ÷ TVL (variable, not guaranteed). Click any pool to pre-fill ±10% CLMM.",
                  "估算 APR 根据 24h 链上成交量 × 1% 费率 ÷ TVL 实时计算（浮动数据，非固定收益）。点击任意池子一键填入 ±10% 集中流动性。"
                )}
              </p>
            </div>
          </div>

          {/* Search + Anchor Filters + Sort Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#DCE7E0]">
            <div className="relative flex-1 max-w-xs">
              <Search className="w-3.5 h-3.5 text-[#3D5A4E] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={poolSearch}
                onChange={(e) => setPoolSearch(e.target.value)}
                placeholder={t("Search symbol or pair…", "搜索代币或交易对…")}
                className="w-full pl-8 pr-3 py-1.5 rounded-md bg-white border border-[#CDDBD3] text-xs text-[#0B3B2C] placeholder:text-[#6B8578] focus:outline-none focus:border-[#0B3B2C]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1 p-0.5 rounded-md bg-[#F2F6F3] border border-[#CDDBD3]">
                {(["all", "ETH", "xStocks", "USDC"] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setPoolAnchorFilter(f)}
                    className={`px-2.5 py-1 rounded text-[11px] font-mono font-semibold transition ${
                      poolAnchorFilter === f
                        ? "bg-[#0B3B2C] text-[#F2F6F3]"
                        : "text-[#3D5A4E] hover:text-[#0B3B2C]"
                    }`}
                  >
                    {f === "all" ? t("All", "全部") : f}
                  </button>
                ))}
              </div>

              <div className="inline-flex items-center gap-1 p-0.5 rounded-md bg-[#F2F6F3] border border-[#CDDBD3]">
                {(
                  [
                    { key: "apr", label: t("Est. APR", "估算 APR") },
                    { key: "tvl", label: "TVL" },
                    { key: "vol", label: t("24h Vol", "24h 量") },
                  ] as const
                ).map((s) => (
                  <button
                    key={s.key}
                    type="button"
                    onClick={() => setPoolSort(s.key)}
                    className={`px-2.5 py-1 rounded text-[11px] font-mono font-semibold transition ${
                      poolSort === s.key
                        ? "bg-white text-[#0B3B2C] shadow-2xs"
                        : "text-[#3D5A4E] hover:text-[#0B3B2C]"
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {filteredTopPools.length === 0 ? (
            <div className="py-10 text-center text-xs font-mono text-[#3D5A4E]">
              {topYieldPools.length === 0
                ? t("Loading live Ink V4 pool yields…", "正在加载 Ink V4 资金池实时收益率…")
                : t("No pools match your filter.", "没有符合筛选条件的资金池。")}
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden sm:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#DCE7E0] text-[11px] font-mono font-semibold uppercase tracking-wider text-[#3D5A4E]">
                      <th className="py-2.5 pr-2 w-12">№</th>
                      <th className="py-2.5 pr-3">{t("Pool", "交易对")}</th>
                      <th className="py-2.5 px-3 text-right">TVL</th>
                      <th className="py-2.5 px-3 text-right">{t("24h Vol", "24h 成交量")}</th>
                      <th className="py-2.5 px-3 text-right">{t("Full Est. APR", "全区间估算")}</th>
                      <th className="py-2.5 px-3 text-right">{t("±10% Est. APR", "±10% 估算")}</th>
                      <th className="py-2.5 pl-3 text-right">{t("Action", "操作")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E4EDE7] text-xs">
                    {filteredTopPools.map((row, idx) => (
                      <tr key={row.token.address} className="hover:bg-[#F2F6F3]/70 transition">
                        <td className="py-3 pr-2 font-serif text-sm text-[#3D5A4E] whitespace-nowrap">
                          № {idx + 1}
                        </td>
                        <td className="py-3 pr-3 whitespace-nowrap">
                          <div className="flex items-center gap-2.5">
                            <TokenAvatar symbol={row.token.symbol} imageURI={row.token.imageURI} size="sm" />
                            <div>
                              <div className="font-bold text-[#0B3B2C] inline-flex items-center gap-1.5">
                                {row.token.symbol} / {row.anchorDisp}
                                <span className="px-1.5 py-0.5 rounded-sm bg-emerald-50 border border-emerald-200 text-[10px] font-mono font-semibold text-[#0B3B2C]">
                                  1%
                                </span>
                              </div>
                              <div className="text-[11px] text-[#3D5A4E] truncate max-w-[160px]">{row.token.name}</div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-[#0B3B2C] whitespace-nowrap">
                          {fmtUsd(row.tvlUsd)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-[#0B3B2C] whitespace-nowrap">
                          {fmtUsd(row.vol24h)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-[#3D5A4E] whitespace-nowrap">
                          {fmtApr(row.baseApr)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          <span className="font-bold text-[#0F5C43]">{fmtApr(row.tightApr)}</span>
                          <span className="block text-[10px] text-[#3D5A4E]">
                            ±5%: {fmtApr(row.turboApr)}
                          </span>
                        </td>
                        <td className="py-3 pl-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleSelectTopPool(row.token.anchorToken, row.token.address, 10)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-[#0B3B2C] hover:bg-[#082C21] text-[#F2F6F3] text-[11px] font-semibold transition"
                          >
                            <Zap className="w-3 h-3 text-emerald-300" />
                            {t("Add LP", "注入 LP")}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Cards (< sm) */}
              <div className="sm:hidden divide-y divide-[#E4EDE7]">
                {filteredTopPools.map((row, idx) => (
                  <div key={row.token.address} className="py-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-serif text-sm text-[#3D5A4E] shrink-0">№ {idx + 1}</span>
                        <TokenAvatar symbol={row.token.symbol} imageURI={row.token.imageURI} size="sm" />
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-[#0B3B2C] truncate">
                            {row.token.symbol} / {row.anchorDisp}
                          </div>
                          <div className="text-[11px] font-mono text-[#3D5A4E]">
                            TVL {fmtUsd(row.tvlUsd)} · 24h {fmtUsd(row.vol24h)}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleSelectTopPool(row.token.anchorToken, row.token.address, 10)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-[#0B3B2C] text-[#F2F6F3] text-[11px] font-semibold shrink-0"
                      >
                        <Zap className="w-3 h-3 text-emerald-300" />
                        {t("Add LP", "注入 LP")}
                      </button>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-[11px] font-mono bg-[#F2F6F3] border border-[#CDDBD3] rounded-lg px-2.5 py-2">
                      <div>
                        <span className="block text-[10px] text-[#3D5A4E]">Full (1×)</span>
                        <span className="font-semibold text-[#0B3B2C] tabular-nums">{fmtApr(row.baseApr)}</span>
                      </div>
                      <div>
                        <span className="block text-[10px] text-[#3D5A4E]">±10% Tight</span>
                        <span className="font-bold text-[#0F5C43] tabular-nums">{fmtApr(row.tightApr)}</span>
                      </div>
                      <div className="text-right">
                        <span className="block text-[10px] text-[#3D5A4E]">±5% Turbo</span>
                        <span className="font-bold text-[#0F5C43] tabular-nums">{fmtApr(row.turboApr)}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
      ) : tab === "add" ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Main Add LP Card */}
          <section className="lg:col-span-7 swiss-card rounded-3xl p-5 sm:p-6 space-y-5">
            {/* Token Pair Selection */}
            <div className="space-y-2">
              <div className="text-xs font-semibold text-[#525866]">{t("1. Select Pair", "1. 选择交易对")}</div>
              <div className="grid grid-cols-2 gap-3">
                {(["A", "B"] as const).map((side) => {
                  const tk = side === "A" ? tokenA : tokenB;
                  return (
                    <button
                      key={side}
                      type="button"
                      onClick={() => setPickerSide(side)}
                      className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-[#FAFAF8] hover:bg-[#F3F4F6] border border-[#E2E4EA] transition text-left"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        {tk?.category === "launchpad" ? (
                          <TokenAvatar symbol={tk.symbol} imageURI={tk.imageURI} size="sm" />
                        ) : (
                          <StockBadge symbol={tk?.symbol || "ETH"} size="sm" />
                        )}
                        <span className="text-sm font-semibold text-[#0B0D12] truncate">
                          {tk?.displaySymbol || "Select"}
                        </span>
                      </span>
                      <ChevronDown className="w-4 h-4 text-[#6B7280] shrink-0" />
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Fee Tier */}
            <div className="space-y-2">
              <div className="text-xs font-semibold text-[#525866]">{t("2. Fee Tier", "2. 手续费档位")}</div>
              <div className="grid grid-cols-3 gap-2">
                {FEE_TIERS.map((ft) => (
                  <button
                    key={ft.fee}
                    type="button"
                    onClick={() => setFeeTier(ft.fee)}
                    className={`p-3 rounded-2xl border text-left transition ${
                      feeTier === ft.fee
                        ? "border-[#0B0D12] bg-[#0B0D12] text-white"
                        : "border-[#E2E4EA] bg-white hover:border-[#0B0D12]/40 text-[#0B0D12]"
                    }`}
                  >
                    <div className="text-sm font-bold font-mono">{ft.label}</div>
                    <div className={`text-[11px] mt-0.5 ${feeTier === ft.fee ? "opacity-75" : "text-[#6B7280]"}`}>
                      {t(ft.descEn, ft.descZh)}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Range Mode (CLMM Presets) */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#525866]">
                  {t("3. Price Range (CLMM Boost)", "3. 价格区间（集中收益加成）")}
                </span>
                <div className="inline-flex rounded-full bg-[#F3F4F6] p-0.5 border border-[#E2E4EA] shrink-0">
                  <button
                    type="button"
                    onClick={() => setRangeMode("custom")}
                    disabled={poolTick === null}
                    className={`px-3 py-1 rounded-full text-[11px] font-semibold transition disabled:opacity-40 ${
                      rangeMode === "custom" ? "bg-white text-[#0B0D12] shadow-2xs" : "text-[#6B7280]"
                    }`}
                  >
                    {t("Concentrated", "集中区间")}
                  </button>
                  <button
                    type="button"
                    onClick={() => setRangeMode("full")}
                    className={`px-3 py-1 rounded-full text-[11px] font-semibold transition ${
                      rangeMode === "full" ? "bg-white text-[#0B0D12] shadow-2xs" : "text-[#6B7280]"
                    }`}
                  >
                    {t("Full (1×)", "全区间 (1×)")}
                  </button>
                </div>
              </div>

              {rangeMode === "custom" && poolTick !== null && (
                <div className="space-y-2">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {RANGE_PRESETS.map((preset) => {
                      const active = rangePct === preset.pct;
                      return (
                        <button
                          key={preset.pct}
                          type="button"
                          onClick={() => setRangePct(preset.pct)}
                          className={`px-2.5 py-2 rounded-2xl border text-left transition ${
                            active
                              ? "border-[#0B0D12] bg-[#0B0D12] text-white"
                              : "border-[#E2E4EA] bg-white hover:border-[#0B0D12]/40 text-[#0B0D12]"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs font-bold font-mono">±{preset.pct}%</span>
                            <span
                              className={`text-[10px] font-mono font-semibold ${
                                active ? "text-emerald-400" : "text-emerald-600"
                              }`}
                            >
                              {preset.mult.toFixed(0)}×
                            </span>
                          </div>
                          <div className={`text-[10px] mt-0.5 ${active ? "opacity-75" : "text-[#6B7280]"}`}>
                            {t(preset.tagEn, preset.tagZh)}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {selectedPoolYield.minPrice && selectedPoolYield.maxPrice && tokenA && tokenB && (
                    <div className="space-y-2.5 bg-[#F2F6F3] border border-[#CDDBD3] rounded-xl p-3">
                      <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[#3D5A4E]">
                        <span>{t("CLMM Depth Band", "集中流动性区间")}</span>
                        <span className="text-[#0B3B2C] font-bold">
                          {selectedPoolYield.mult.toFixed(1)}× {t("Capital Efficiency", "资金效率")}
                        </span>
                      </div>
                      {/* Visual Liquidity Depth Distribution Bar */}
                      <div className="relative h-8 rounded-md bg-white border border-[#DCE7E0] overflow-hidden flex items-end px-1 gap-0.5">
                        {Array.from({ length: 24 }).map((_, i) => {
                          const dist = Math.abs(i - 11.5) / 11.5;
                          const halfSpan = Math.min(1, rangePct / 50);
                          const inRange = dist <= Math.max(0.16, halfSpan);
                          const hPct = inRange ? Math.round(45 + (1 - dist) * 52) : Math.round(14 + (1 - dist) * 14);
                          return (
                            <div
                              key={i}
                              style={{ height: `${hPct}%` }}
                              className={`flex-1 rounded-t-[2px] transition-all duration-300 ${
                                inRange ? "bg-[#0B3B2C]/85" : "bg-[#CDDBD3]/60"
                              }`}
                            />
                          );
                        })}
                        {/* Spot price center marker */}
                        <div className="pointer-events-none absolute inset-y-0 left-1/2 w-[2px] -translate-x-1/2 bg-emerald-500" />
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-[11px] font-mono">
                        <div>
                          <span className="block text-[10px] text-[#3D5A4E]">{t("Min", "最低价")}</span>
                          <span className="font-semibold text-[#0B3B2C] tabular-nums">
                            {fmtNum(selectedPoolYield.minPrice)}
                          </span>
                        </div>
                        <div className="text-center">
                          <span className="block text-[10px] text-emerald-700">{t("Spot", "当前价")}</span>
                          <span className="font-bold text-[#0F5C43] tabular-nums">
                            {poolPriceBPerA ? fmtNum(poolPriceBPerA) : "—"}
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="block text-[10px] text-[#3D5A4E]">{t("Max", "最高价")}</span>
                          <span className="font-semibold text-[#0B3B2C] tabular-nums">
                            {fmtNum(selectedPoolYield.maxPrice)}
                          </span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Initial price if pool doesn't exist */}
            {!poolLoading && !poolAddr && tokenA && tokenB && (
              <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3.5 space-y-2">
                <div className="text-xs font-semibold text-amber-900">
                  {t("New Pool — Set Starting Price", "新资金池 — 设置初始价格")}
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono text-amber-800 shrink-0">1 {tokenA.displaySymbol} =</span>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={initPriceBPerA}
                    onChange={(e) => setInitPriceBPerA(e.target.value)}
                    placeholder="0.00"
                    className="flex-1 px-3 py-1.5 rounded-xl bg-white border border-amber-300 text-sm font-mono font-semibold text-[#0B0D12] focus:outline-none"
                  />
                  <span className="text-xs font-mono text-amber-800 shrink-0">{tokenB.displaySymbol}</span>
                </div>
              </div>
            )}

            {/* Deposit Amounts */}
            <div className="space-y-3">
              <div className="text-xs font-semibold text-[#525866]">{t("4. Deposit Amounts", "4. 注入数量")}</div>

              <div className="rounded-2xl bg-[#FAFAF8] border border-[#E2E4EA] p-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#6B7280]">
                  <span className="font-semibold text-[#0B0D12]">{tokenA?.displaySymbol}</span>
                  <div className="flex items-center gap-1.5 font-mono">
                    <span>
                      {t("Bal:", "余额:")} {fmtNum(balAHuman)}
                    </span>
                    {[0.25, 0.5, 0.75, 1].map((frac) => {
                      const usable = tokenA?.isNativeEth ? Math.max(0, balAHuman - 0.0005) : balAHuman;
                      return (
                        <button
                          key={frac}
                          type="button"
                          onClick={() => handleAmountAChange(fmtNum(usable * frac, 6).replace(/,/g, ""))}
                          className="px-1.5 py-0.5 rounded-md bg-white border border-[#E2E4EA] hover:border-[#0B0D12] text-[10px] font-semibold text-[#0B0D12] transition"
                        >
                          {frac === 1 ? "MAX" : `${frac * 100}%`}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={amountA}
                  onChange={(e) => handleAmountAChange(e.target.value)}
                  placeholder="0.00"
                  className="w-full bg-transparent text-2xl font-bold font-mono text-[#0B0D12] focus:outline-none"
                />
              </div>

              <div className="rounded-2xl bg-[#FAFAF8] border border-[#E2E4EA] p-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#6B7280]">
                  <span className="font-semibold text-[#0B0D12]">{tokenB?.displaySymbol}</span>
                  <div className="flex items-center gap-1.5 font-mono">
                    <span>
                      {t("Bal:", "余额:")} {fmtNum(balBHuman)}
                    </span>
                    {[0.25, 0.5, 0.75, 1].map((frac) => {
                      const usable = tokenB?.isNativeEth ? Math.max(0, balBHuman - 0.0005) : balBHuman;
                      return (
                        <button
                          key={frac}
                          type="button"
                          onClick={() => handleAmountBChange(fmtNum(usable * frac, 6).replace(/,/g, ""))}
                          className="px-1.5 py-0.5 rounded-md bg-white border border-[#E2E4EA] hover:border-[#0B0D12] text-[10px] font-semibold text-[#0B0D12] transition"
                        >
                          {frac === 1 ? "MAX" : `${frac * 100}%`}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={amountB}
                  onChange={(e) => handleAmountBChange(e.target.value)}
                  placeholder="0.00"
                  className="w-full bg-transparent text-2xl font-bold font-mono text-[#0B0D12] focus:outline-none"
                />
              </div>
            </div>

            {errorMsg && (
              <div className="flex items-start gap-2 rounded-2xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}
            {statusMsg && (
              <div className="flex items-center justify-between gap-2 rounded-2xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-800">
                <span className="inline-flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  {statusMsg}
                </span>
                {txHash && (
                  <a
                    href={`${activeChain.blockExplorers.default.url}/tx/${txHash}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-mono underline shrink-0"
                  >
                    Tx <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={handleAddLiquidity}
              className="w-full swiss-btn-primary py-3.5 rounded-full text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              {!isConnected
                ? t("Connect Wallet", "连接钱包")
                : !poolAddr
                  ? t("Create Pool & Add Liquidity", "创建池子并添加流动性")
                  : t("Add Liquidity", "确认添加流动性")}
            </button>
          </section>

          {/* Right Info Panel */}
          <aside className="lg:col-span-5 space-y-4">
            {/* Live Est. LP APR Card */}
            <div className="swiss-card rounded-3xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-[#6B7280] inline-flex items-center gap-1.5">
                  <Zap className="w-3.5 h-3.5 text-emerald-600" />
                  {t("Est. LP Yield (CLMM)", "预估 LP 年化收益")}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[10px] font-mono font-semibold text-emerald-700">
                  {selectedPoolYield.mult.toFixed(1)}× {t("Efficiency", "资金效率")}
                </span>
              </div>

              <div className="flex items-baseline justify-between gap-2">
                <div>
                  <div className="text-3xl sm:text-4xl font-bold font-mono text-emerald-600 tabular-nums tracking-tight">
                    {fmtApr(selectedPoolYield.estApr)}
                  </div>
                  <div className="text-[11px] text-[#6B7280] mt-0.5">
                    {t("Est. APR in active range", "区间内预估年化 APR")} ·{" "}
                    {t("Full:", "全区间:")} <span className="font-mono font-semibold text-[#0B0D12]">{fmtApr(selectedPoolYield.baseApr)}</span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#ECEEF2] text-xs">
                <div>
                  <div className="text-[10px] text-[#6B7280]">TVL</div>
                  <div className="font-mono font-semibold text-[#0B0D12] tabular-nums mt-0.5">
                    {fmtUsd(selectedPoolYield.tvlUsd)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-[#6B7280]">{t("24h Vol", "24h 成交量")}</div>
                  <div className="font-mono font-semibold text-[#0B0D12] tabular-nums mt-0.5">
                    {fmtUsd(selectedPoolYield.vol24h)}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] text-[#6B7280]">{t("24h Fees", "24h 手续费")}</div>
                  <div className="font-mono font-semibold text-emerald-600 tabular-nums mt-0.5">
                    {fmtUsd(selectedPoolYield.fees24h)}
                  </div>
                </div>
              </div>
            </div>

            <div className="swiss-card rounded-3xl p-5 space-y-3.5">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-[#6B7280]">
                  {t("Pool Status", "资金池状态")}
                </h2>
                {poolLoading && <Loader2 className="w-3.5 h-3.5 animate-spin text-[#6B7280]" />}
              </div>
              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[#6B7280]">{t("Status", "状态")}</span>
                  <span className={`font-semibold ${poolAddr ? "text-emerald-600" : "text-amber-600"}`}>
                    {poolAddr ? t("Active V4 Pool", "活跃 V4 池") : t("Not Initialized", "尚未初始化")}
                  </span>
                </div>
                {poolAddr && (
                  <div className="flex items-center justify-between">
                    <span className="text-[#6B7280]">{t("Pool Contract", "池子合约")}</span>
                    <a
                      href={`${activeChain.blockExplorers.default.url}/address/${poolAddr}`}
                      target="_blank"
                      rel="noreferrer"
                      className="font-mono text-[#0B0D12] hover:underline inline-flex items-center gap-1"
                    >
                      {shortAddr(poolAddr)} <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                )}
                {poolPriceBPerA && tokenA && tokenB && (
                  <div className="flex items-center justify-between">
                    <span className="text-[#6B7280]">{t("Spot Price", "当前现货价")}</span>
                    <span className="font-mono font-semibold text-[#0B0D12]">
                      1 {tokenA.displaySymbol} = {fmtNum(poolPriceBPerA)} {tokenB.displaySymbol}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between">
                  <span className="text-[#6B7280]">{t("Range", "流动性区间")}</span>
                  <span className="font-mono text-[#0B0D12]">
                    {rangeMode === "full" ? t("Full Range (0 → ∞)", "全区间 (0 → ∞)") : `±${rangePct}% (${selectedPoolYield.mult.toFixed(0)}×)`}
                  </span>
                </div>
              </div>
            </div>

            {/* Quick-Pick Top Yielding Pools */}
            {topYieldPools.length > 0 && (
              <div className="swiss-card rounded-3xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-[#6B7280] inline-flex items-center gap-1.5">
                    <Flame className="w-3.5 h-3.5 text-emerald-600" />
                    {t("Top Yielding Pools", "热门高收益池")}
                  </h2>
                  <button
                    type="button"
                    onClick={() => setTab("top")}
                    className="text-[11px] font-semibold text-[#0B0D12] hover:underline"
                  >
                    {t("View all →", "查看全部 →")}
                  </button>
                </div>
                <div className="divide-y divide-[#ECEEF2]">
                  {topYieldPools.slice(0, 4).map((row) => (
                    <button
                      key={row.token.address}
                      type="button"
                      onClick={() => handleSelectTopPool(row.token.anchorToken, row.token.address, 10)}
                      className="w-full py-2.5 flex items-center justify-between gap-2 text-left hover:bg-[#FAFAF8] rounded-xl px-1.5 -mx-1.5 transition"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <TokenAvatar symbol={row.token.symbol} imageURI={row.token.imageURI} size="sm" />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[#0B0D12] truncate">
                            {row.token.symbol} / {row.anchorDisp}
                          </div>
                          <div className="text-[10px] font-mono text-[#6B7280]">
                            1% · Vol {fmtUsd(row.vol24h)}
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-xs font-bold font-mono text-emerald-600 tabular-nums">
                          {fmtApr(row.tightApr)}
                        </div>
                        <div className="text-[10px] text-[#6B7280]">±10% APR</div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="swiss-card rounded-3xl p-5 space-y-2 text-xs text-[#525866] leading-relaxed">
              <div className="font-semibold text-[#0B0D12]">{t("Direct On-Chain Uniswap V4", "官方 Uniswap V4 链上直连")}</div>
              <p>
                {t(
                  "LP positions are minted directly as official Uniswap V4 NFTs to your wallet on Ink Mainnet. MERIDIAN never custodies your LP tokens — claim fees or remove liquidity anytime.",
                  "流动性头寸直接以官方 Uniswap V4 NFT 形式铸造至您的钱包，MERIDIAN 零托管，您可随时领取手续费或移除流动性。"
                )}
              </p>
            </div>
          </aside>
        </div>
      ) : (
        /* My LP Positions Tab */
        <section className="swiss-card rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#0B0D12]">{t("Your Uniswap V4 LP NFTs", "我的 Uniswap V4 LP NFT")}</h2>
            <button
              type="button"
              onClick={loadPositions}
              disabled={loadingPos}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-[#E2E4EA] text-xs font-semibold text-[#525866] hover:text-[#0B0D12]"
            >
              <RefreshCw className={`w-3 h-3 ${loadingPos ? "animate-spin" : ""}`} />
              {t("Refresh", "刷新")}
            </button>
          </div>

          {!isConnected ? (
            <div className="py-10 text-center space-y-3">
              <p className="text-sm text-[#525866]">{t("Connect your wallet to view and manage your LP positions.", "连接钱包查看并管理您的 LP 头寸。")}</p>
              <button
                type="button"
                onClick={() => setShowConnectModal(true)}
                className="swiss-btn-primary px-5 py-2.5 rounded-full text-xs font-semibold"
              >
                {t("Connect Wallet", "连接钱包")}
              </button>
            </div>
          ) : loadingPos ? (
            <div className="py-10 text-center text-xs font-mono text-[#6B7280]">{t("Loading on-chain positions…", "正在加载链上 LP 头寸…")}</div>
          ) : positions.length === 0 ? (
            <div className="py-10 text-center space-y-3">
              <p className="text-sm text-[#6B7280]">{t("No active Uniswap V4 LP positions found for this wallet.", "该钱包暂无活跃的 Uniswap V4 LP 头寸。")}</p>
              <button
                type="button"
                onClick={() => setTab("add")}
                className="swiss-btn-primary px-5 py-2 rounded-full text-xs font-semibold"
              >
                {t("Add Your First LP", "添加第一笔流动性")}
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#ECEEF2]">
              {positions.map((pos) => {
                const isFull = pos.tickLower <= -887200 && pos.tickUpper >= 887200;
                const owed0 = Number(formatUnits(pos.tokensOwed0, pos.decimals0));
                const owed1 = Number(formatUnits(pos.tokensOwed1, pos.decimals1));
                return (
                  <div key={pos.tokenId.toString()} className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-base font-bold text-[#0B0D12]">
                          {pos.symbol0} / {pos.symbol1}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-[#F3F4F6] text-[11px] font-mono font-semibold text-[#525866]">
                          {(pos.fee / 10000).toFixed(pos.fee < 1000 ? 2 : 1).replace(/\.0$/, "")}%
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-semibold">
                          {isFull ? t("Full Range", "全区间") : `${pos.tickLower} → ${pos.tickUpper}`}
                        </span>
                        <span className="text-xs font-mono text-[#8A909E]">#{pos.tokenId.toString()}</span>
                      </div>
                      <div className="text-xs font-mono text-[#6B7280]">
                        {t("Unclaimed:", "待领手续费:")} {fmtNum(owed0)} {pos.symbol0} · {fmtNum(owed1)} {pos.symbol1}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={posBusyId !== null}
                        onClick={() => handleCollect(pos)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-xs font-semibold text-emerald-800 transition disabled:opacity-50"
                      >
                        {posBusyId === `collect-${pos.tokenId}` ? <Loader2 className="w-3 h-3 animate-spin" /> : <Coins className="w-3 h-3" />}
                        {t("Claim Fees", "领取手续费")}
                      </button>
                      {pos.liquidity > 0n && (
                        <>
                          <button
                            type="button"
                            disabled={posBusyId !== null}
                            onClick={() => handleRemove(pos, 50)}
                            className="px-3 py-1.5 rounded-full bg-white border border-[#E2E4EA] hover:border-[#0B0D12] text-xs font-semibold text-[#0B0D12] transition disabled:opacity-50"
                          >
                            {posBusyId === `rm-${pos.tokenId}-50` ? "…" : t("Remove 50%", "移除 50%")}
                          </button>
                          <button
                            type="button"
                            disabled={posBusyId !== null}
                            onClick={() => handleRemove(pos, 100)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-red-50 hover:bg-red-100 border border-red-200 text-xs font-semibold text-red-700 transition disabled:opacity-50"
                          >
                            {posBusyId === `rm-${pos.tokenId}-100` ? <Loader2 className="w-3 h-3 animate-spin" /> : <Trash2 className="w-3 h-3" />}
                            {t("Remove 100%", "全部移除")}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Token Picker Modal */}
      {pickerSide && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPickerSide(null)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-white border border-[#E2E4EA] p-5 shadow-2xl space-y-4 max-h-[82vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#0B0D12]">{t("Select a token", "选择代币")}</h3>
              <button
                type="button"
                onClick={() => setPickerSide(null)}
                className="p-1.5 rounded-full hover:bg-black/5 text-[#525866]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="relative">
              <Search className="w-4 h-4 text-[#8A909E] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={pickerSearch}
                onChange={(e) => setPickerSearch(e.target.value)}
                placeholder={t("Search ticker or paste 0x address…", "搜索代码或粘贴 0x 合约地址…")}
                className="w-full pl-10 pr-4 py-2.5 rounded-2xl bg-[#FAFAF8] border border-[#E2E4EA] text-sm text-[#0B0D12] focus:outline-none focus:border-[#0B0D12]"
              />
            </div>

            {isAddress(pickerSearch.trim()) && filteredPickerTokens.length === 0 && (
              <button
                type="button"
                onClick={() => handleImportCustom(pickerSearch.trim())}
                className="w-full py-2.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 transition"
              >
                {t("Import Custom ERC-20:", "导入自定义 ERC-20：")} {shortAddr(pickerSearch.trim())}
              </button>
            )}

            <div className="overflow-y-auto divide-y divide-[#F0F1F4] flex-1">
              {filteredPickerTokens.map((tk) => (
                <button
                  key={tk.address}
                  type="button"
                  onClick={() => {
                    if (pickerSide === "A") setAddrA(tk.address);
                    else setAddrB(tk.address);
                    setPickerSide(null);
                    setPickerSearch("");
                  }}
                  className="w-full flex items-center justify-between py-2.5 px-2 hover:bg-[#FAFAF8] rounded-xl transition text-left"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    {tk.category === "launchpad" ? (
                      <TokenAvatar symbol={tk.symbol} imageURI={tk.imageURI} size="sm" />
                    ) : (
                      <StockBadge symbol={tk.symbol} size="sm" />
                    )}
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-[#0B0D12] truncate">{tk.displaySymbol}</span>
                      <span className="block text-[11px] text-[#6B7280] truncate">{tk.name}</span>
                    </span>
                  </span>
                  <span className="text-[11px] font-mono text-[#8A909E] shrink-0">{shortAddr(tk.address)}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
