import { useState, useEffect, useCallback } from "react";
import { encodeAbiParameters, formatEther, formatUnits, keccak256, zeroAddress, type Address } from "viem";
import deploymentsRaw from "../config/deployments.json";
import {
  DEEP_FACTORY_ABI,
  UNISWAP_V3_POOL_ABI,
  DEEPX_VAULT_FACTORY_ABI,
  DEEPX_VAULT_ABI,
} from "../config/abis";
import {
  MERIDIAN_V4_ADDRESSES,
  MERIDIAN_V4_FACTORY_ABI,
  MERIDIAN_V4_HOOK_ABI,
} from "../config/v4";

const V4_TOKEN_META_ABI = [
  { type: "function", name: "name", stateMutability: "view", inputs: [], outputs: [{ name: "", type: "string" }] },
  { type: "function", name: "symbol", stateMutability: "view", inputs: [], outputs: [{ name: "", type: "string" }] },
  { type: "function", name: "totalSupply", stateMutability: "view", inputs: [], outputs: [{ name: "", type: "uint256" }] },
  { type: "function", name: "imageURI", stateMutability: "view", inputs: [], outputs: [{ name: "", type: "string" }] },
  { type: "function", name: "description", stateMutability: "view", inputs: [], outputs: [{ name: "", type: "string" }] },
  { type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ name: "account", type: "address" }], outputs: [{ name: "", type: "uint256" }] },
] as const;

const V4_EXTSLOAD_ABI = [
  {
    type: "function",
    name: "extsload",
    stateMutability: "view",
    inputs: [{ name: "slot", type: "bytes32" }],
    outputs: [{ name: "value", type: "bytes32" }],
  },
] as const;

const DEAD_ADDRESS = "0x000000000000000000000000000000000000dEaD" as const;
const BALANCE_OF_ABI = [
  {
    type: "function",
    name: "balanceOf",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ name: "", type: "uint256" }],
  },
] as const;
import { getStockMeta, getAnchorDecimals } from "../config/stocks";
import { useWallet } from "../context/WalletContext";

export function sqrtPriceX96ToAnchorPrice(
  sqrtPriceX96: bigint,
  tokenAddr: string,
  anchorAddr: string,
  anchorDecimals: number
): number {
  if (sqrtPriceX96 <= 0n) return 0;
  const sqrtNum = Number(sqrtPriceX96) / 2 ** 96;
  const price1Per0Raw = sqrtNum * sqrtNum;
  if (!Number.isFinite(price1Per0Raw) || price1Per0Raw <= 0) return 0;
  const tokenIs0 = tokenAddr.toLowerCase() < anchorAddr.toLowerCase();
  const decScale = 10 ** (18 - anchorDecimals);
  return tokenIs0 ? price1Per0Raw * decScale : (1 / price1Per0Raw) * decScale;
}

export interface AnchorMarketItem {
  address: Address;
  symbol: string;
  xSymbol?: string;
  name: string;
  priceUsd: number;
  decimals?: number;
  category?: "stock" | "crypto";
  isNew?: boolean;
}

export interface TokenItem {
  address: Address;
  pool: Address;
  anchorToken: Address;
  anchorSymbol: string;
  creator: Address;
  name: string;
  symbol: string;
  imageURI: string;
  description: string;
  socials: string;
  createdAt: number;
  totalSupply: number;
  tradeFeeBps: number;
  feeMode: number;
  antiSnipe: boolean;
  spotPriceAnchor: number;
  anchorPriceUsd: number;
  priceUsd: number;
  fdvUsd: number;
  volume24hUsd: number;
  totalTokensBurned: number;
  claimedFeesUsd: number;
  unclaimedFeesUsd: number;
  unclaimedBurnTokens: number;
  tradeCount: number;
  isLive: boolean;
  isV4?: boolean;
  v4PoolId?: `0x${string}`;
}

export interface VaultItem {
  address: Address;
  anchorToken: Address;
  anchorSymbol: string;
  name: string;
  symbol: string;
  underlyingSymbol: string;
  leverage: number;
  navAnchor: number;
  navUsd: number;
  tvlAnchor: number;
  tvlUsd: number;
  capAnchor: number;
  capUsd: number;
  capPct: number;
  isLive: boolean;
}

const deployments = deploymentsRaw as Record<string, any>;

// Hidden test tokens excluded from public listings
const HIDDEN_TOKENS = new Set<string>([
  "0x9eeacafa177bee42be90d6e6c30647c6ac7f06ab",
]);

// HD image upgrades for the 2 tokens launched before the 512x512 CDN uploader
const LEGACY_HD_IMAGES: Record<string, string> = {
  "0xa90e526ca66200578d599d9e2682bb88f7bb2ed8": "https://meridianx.fun/api/img/e8352e3c464c6658",
  "0xf0c33d80e7265cfcc58c6af2c71436060bbffc1d": "https://meridianx.fun/api/img/e8352e3c464c6658",
};

interface CachedData {
  anchors: AnchorMarketItem[];
  tokens: TokenItem[];
  vaults: VaultItem[];
  updatedAt: number;
}

function fetchJsonFast(url: string, timeoutMs = 2500): Promise<any> {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { signal: controller.signal })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null)
    .finally(() => clearTimeout(id));
}

const CACHE_TTL_MS = 12_000;
const STORAGE_PREFIX = "meridian_launchpad_cache_v6_";
const memCache = new Map<number, CachedData>();
const inflightByChain = new Map<number, Promise<void>>();
const listeners = new Set<() => void>();

function notifyListeners() {
  for (const fn of listeners) fn();
}

function readInitialCache(chainId: number): CachedData | null {
  const mem = memCache.get(chainId);
  if (mem) return mem;
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + chainId);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedData;
    if (Array.isArray(parsed?.tokens) && Array.isArray(parsed?.vaults)) {
      memCache.set(chainId, parsed);
      return parsed;
    }
  } catch {}
  return null;
}

function writeCache(chainId: number, data: CachedData) {
  memCache.set(chainId, data);
  try {
    localStorage.setItem(STORAGE_PREFIX + chainId, JSON.stringify(data));
  } catch {}
  notifyListeners();
}

export function useDeployment() {
  const { selectedChainId } = useWallet();
  const dep = deployments[String(selectedChainId)] ?? null;
  return {
    deployment: dep as {
      chainId: number;
      treasury: Address;
      deepFactory: Address;
      deepXVaultFactory: Address;
      meridianStaking?: Address;
      factoryVersion?: string;
      uniswapV3?: {
        factory: Address;
        positionManager: Address;
        swapRouter: Address;
        quoterV2: Address;
        poolFee: number;
      };
      anchors: Record<
        string,
        {
          address: Address;
          symbol: string;
          xSymbol?: string;
          name: string;
          priceUsd: number;
          decimals?: number;
          category?: "stock" | "crypto";
          isNew?: boolean;
        }
      >;
    } | null,
    isDeployed: Boolean(dep?.deepFactory),
  };
}

export function useLaunchpadData() {
  const { publicClient, selectedChainId } = useWallet();
  const { deployment, isDeployed } = useDeployment();

  const [, setTick] = useState(0);
  const cached = readInitialCache(selectedChainId);

  const [loading, setLoading] = useState(!cached);

  useEffect(() => {
    const cb = () => setTick((t) => t + 1);
    listeners.add(cb);
    return () => {
      listeners.delete(cb);
    };
  }, []);

  const fetchFresh = useCallback(
    async (force = false) => {
      if (!isDeployed || !deployment) {
        setLoading(false);
        return;
      }

      const existing = memCache.get(selectedChainId);
      if (!force && existing && Date.now() - existing.updatedAt < CACHE_TTL_MS) {
        setLoading(false);
        return;
      }

      const running = inflightByChain.get(selectedChainId);
      if (running && !force) {
        await running;
        setLoading(false);
        return;
      }

      if (!existing) setLoading(true);

      const job = (async () => {
        try {
          const anchorEntries = Object.values(deployment.anchors);
          const addrs = anchorEntries.map((a) => a.address);
          const anchorChunks: string[][] = [];
          for (let i = 0; i < addrs.length; i += 28) anchorChunks.push(addrs.slice(i, i + 28));

          // Batch 1: Run DexScreener anchor prices + on-chain getAllTokens + getAllVaults ALL in parallel
          const [anchorDexLists, rawTokens, rawVaults] = await Promise.all([
            Promise.all(
              anchorChunks.map((c) =>
                fetchJsonFast(`https://api.dexscreener.com/tokens/v1/ink/${c.join(",")}`, 2200).then(
                  (d) => (Array.isArray(d) ? d : [])
                )
              )
            ),
            publicClient.readContract({
              address: deployment.deepFactory,
              abi: DEEP_FACTORY_ABI,
              functionName: "getAllTokens",
            }),
            publicClient.readContract({
              address: deployment.deepXVaultFactory,
              abi: DEEPX_VAULT_FACTORY_ABI,
              functionName: "getAllVaults",
            }),
          ]);

          const livePriceByAddr = new Map<string, number>();
          const bestLiqByAddr = new Map<string, number>();
          for (const list of anchorDexLists) {
            if (!Array.isArray(list)) continue;
            for (const p of list) {
              const liq = Number(p?.liquidity?.usd || 0);
              if (liq < 1000) continue; // Ignore tiny junk pools (e.g. $22 WETH/ETH)
              const baseAddr = String(p?.baseToken?.address || "").toLowerCase();
              const baseUsd = Number(p?.priceUsd || 0);
              if (baseAddr && baseUsd > 0 && liq >= (bestLiqByAddr.get(baseAddr) ?? 0)) {
                bestLiqByAddr.set(baseAddr, liq);
                livePriceByAddr.set(baseAddr, baseUsd);
              }
              const quoteAddr = String(p?.quoteToken?.address || "").toLowerCase();
              const priceNative = Number(p?.priceNative || 0);
              if (quoteAddr && baseUsd > 0 && priceNative > 0 && liq >= (bestLiqByAddr.get(quoteAddr) ?? 0)) {
                const quoteUsd = baseUsd / priceNative;
                if (Number.isFinite(quoteUsd) && quoteUsd > 0) {
                  bestLiqByAddr.set(quoteAddr, liq);
                  livePriceByAddr.set(quoteAddr, quoteUsd);
                }
              }
            }
          }

          const hydratedAnchors = anchorEntries.map((a) => {
            const liveUsd = livePriceByAddr.get(a.address.toLowerCase());
            return liveUsd && liveUsd > 0 ? { ...a, priceUsd: liveUsd } : a;
          });
          const anchorByAddr = new Map(hydratedAnchors.map((a) => [a.address.toLowerCase(), a]));

          const visibleRawTokens = rawTokens.filter(
            (t) => !HIDDEN_TOKENS.has(t.token.toLowerCase())
          );

          // Batch 2: Run DexScreener pool stats + ONE Multicall3 RPC batch for ALL tokens & vaults in parallel
          const poolChunks: string[][] = [];
          const poolAddrs = visibleRawTokens.map((t) => t.pool);
          for (let i = 0; i < poolAddrs.length; i += 28) poolChunks.push(poolAddrs.slice(i, i + 28));

          const multicallContracts = [
            ...visibleRawTokens.flatMap((t) => [
              { address: t.pool, abi: UNISWAP_V3_POOL_ABI, functionName: "slot0" as const },
              {
                address: deployment.deepFactory,
                abi: DEEP_FACTORY_ABI,
                functionName: "tokenAnchorFeesClaimed" as const,
                args: [t.token] as const,
              },
              {
                address: deployment.deepFactory,
                abi: DEEP_FACTORY_ABI,
                functionName: "tokenBurnedFromFees" as const,
                args: [t.token] as const,
              },
              {
                address: t.token,
                abi: BALANCE_OF_ABI,
                functionName: "balanceOf" as const,
                args: [DEAD_ADDRESS] as const,
              },
            ]),
            ...rawVaults.flatMap((v) => [
              { address: v.vault, abi: DEEPX_VAULT_ABI, functionName: "navPerShareE18" as const },
              { address: v.vault, abi: DEEPX_VAULT_ABI, functionName: "vaultBalanceAnchor" as const },
            ]),
          ];

          const [poolDexLists, mcResults] = await Promise.all([
            poolChunks.length > 0
              ? Promise.all(
                  poolChunks.map((c) =>
                    fetchJsonFast(`https://api.dexscreener.com/latest/dex/pairs/ink/${c.join(",")}`, 2200)
                  )
                )
              : Promise.resolve([]),
            multicallContracts.length > 0
              ? publicClient.multicall({
                  contracts: multicallContracts as any,
                  multicallAddress: "0xcA11bde05977b3631167028862bE2a173976CA11",
                  allowFailure: true,
                })
              : Promise.resolve([]),
          ]);

          const tokenRpcResults = visibleRawTokens.map((t, idx) => {
            const base = idx * 4;
            const slot0Res = mcResults[base];
            const claimedRes = mcResults[base + 1];
            const burnedRes = mcResults[base + 2];
            const deadRes = mcResults[base + 3];
            const slot0 = (
              slot0Res?.status === "success" ? slot0Res.result : [0n, 0, 0, 0, 0, 0, false]
            ) as readonly [bigint, number, number, number, number, number, boolean];
            const claimedAnchor = (claimedRes?.status === "success" ? claimedRes.result : 0n) as bigint;
            const feeBurned = (burnedRes?.status === "success" ? burnedRes.result : 0n) as bigint;
            const deadBal = (deadRes?.status === "success" ? deadRes.result : 0n) as bigint;
            const burned = deadBal > feeBurned ? deadBal : feeBurned;
            return { t, slot0, claimedAnchor, burned };
          });

          const vaultOffset = visibleRawTokens.length * 4;
          const enrichedVaults = rawVaults.map((v, idx) => {
            const anchorInfo = anchorByAddr.get(v.anchorToken.toLowerCase());
            const anchorSymbol = anchorInfo?.symbol ?? v.underlyingSymbol ?? "NVDA";
            const anchorPriceUsd = anchorInfo?.priceUsd ?? getStockMeta(anchorSymbol).priceUsd;

            const navRes = mcResults[vaultOffset + idx * 2];
            const tvlRes = mcResults[vaultOffset + idx * 2 + 1];
            const navE18 = (navRes?.status === "success" ? navRes.result : 10n ** 18n) as bigint;
            const tvlAnchorWei = (tvlRes?.status === "success" ? tvlRes.result : 0n) as bigint;

            const navAnchor = Number(formatEther(navE18));
            const tvlAnchor = Number(formatEther(tvlAnchorWei));
            const capAnchor = Number(formatEther(v.tvlCapAnchor));

            return {
              address: v.vault,
              anchorToken: v.anchorToken,
              anchorSymbol,
              name: v.name,
              symbol: v.symbol,
              underlyingSymbol: v.underlyingSymbol,
              leverage: Number(v.leverage),
              navAnchor,
              navUsd: navAnchor * anchorPriceUsd,
              tvlAnchor,
              tvlUsd: tvlAnchor * anchorPriceUsd,
              capAnchor,
              capUsd: capAnchor * anchorPriceUsd,
              capPct: capAnchor > 0 ? Math.min(100, Math.round((tvlAnchor / capAnchor) * 100)) : 0,
              isLive: true,
            };
          });

          const dexStatsByPool = new Map<
            string,
            { volume24hUsd: number; tradeCount: number; priceUsd: number; fdvUsd: number }
          >();
          for (const json of poolDexLists) {
            for (const p of json?.pairs || []) {
              const poolKey = String(p?.pairAddress || "").toLowerCase();
              if (!poolKey) continue;
              dexStatsByPool.set(poolKey, {
                volume24hUsd: Number(p?.volume?.h24 || 0),
                tradeCount: Number(p?.txns?.h24?.buys || 0) + Number(p?.txns?.h24?.sells || 0),
                priceUsd: Number(p?.priceUsd || 0),
                fdvUsd: Number(p?.marketCap || p?.fdv || 0),
              });
            }
          }

          const enrichedTokens: TokenItem[] = tokenRpcResults.map(({ t, slot0, claimedAnchor, burned }) => {
            const anchorInfo = anchorByAddr.get(t.anchorToken.toLowerCase());
            const anchorSymbol = anchorInfo?.symbol ?? "NVDA";
            const baseAnchorPriceUsd = anchorInfo?.priceUsd ?? getStockMeta(anchorSymbol).priceUsd;
            const anchorDecimals = anchorInfo?.decimals ?? getAnchorDecimals(anchorSymbol);
            const totalSupply = Number(formatEther(t.totalSupply)) || 1_000_000_000;
            const spotPriceAnchor = sqrtPriceX96ToAnchorPrice(slot0[0], t.token, t.anchorToken, anchorDecimals);
            const dexStats = dexStatsByPool.get(t.pool.toLowerCase());

            // Sync exact price & MCAP with DexScreener when indexed; fallback to live on-chain spot * live anchor USD
            const priceUsd =
              dexStats && dexStats.priceUsd > 0 ? dexStats.priceUsd : spotPriceAnchor * baseAnchorPriceUsd;
            const fdvUsd =
              dexStats && dexStats.fdvUsd > 0 ? dexStats.fdvUsd : priceUsd * totalSupply;
            const anchorPriceUsd =
              dexStats && dexStats.priceUsd > 0 && spotPriceAnchor > 0
                ? dexStats.priceUsd / spotPriceAnchor
                : baseAnchorPriceUsd;

            return {
              address: t.token,
              pool: t.pool,
              anchorToken: t.anchorToken,
              anchorSymbol,
              creator: t.creator,
              name: t.name,
              symbol: t.symbol,
              imageURI: LEGACY_HD_IMAGES[t.token.toLowerCase()] ?? t.imageURI,
              description: t.description,
              socials: t.socials,
              createdAt: Number(t.createdAt),
              totalSupply,
              tradeFeeBps: Number(t.tradeFeeBps) || 100,
              feeMode: Number(t.feeMode),
              antiSnipe: Boolean(t.antiSnipe),
              spotPriceAnchor,
              anchorPriceUsd,
              priceUsd,
              fdvUsd,
              volume24hUsd: dexStats?.volume24hUsd ?? 0,
              totalTokensBurned: Number(formatEther(burned)),
              claimedFeesUsd: Number(formatUnits(claimedAnchor, anchorDecimals)) * anchorPriceUsd,
              unclaimedFeesUsd: 0,
              unclaimedBurnTokens: 0,
              tradeCount: dexStats?.tradeCount ?? 0,
              isLive: true,
            };
          });

          // Also index all live Uniswap V4 tokens from MeridianV4Factory (Ink Mainnet 57073)
          let v4Tokens: TokenItem[] = [];
          if (selectedChainId === 57073) {
            try {
              const totalV4 = await publicClient
                .readContract({
                  address: MERIDIAN_V4_ADDRESSES.factory,
                  abi: MERIDIAN_V4_FACTORY_ABI,
                  functionName: "totalLaunches",
                })
                .catch(() => 0n);
              const v4Count = Number(totalV4);
              const v4Indices = Array.from(
                { length: Math.min(v4Count, 50) },
                (_, idx) => v4Count - 1 - idx
              );
              const v4RawList = await Promise.all(
                v4Indices.map(async (i) => {
                  const rec = await publicClient.readContract({
                    address: MERIDIAN_V4_ADDRESSES.factory,
                    abi: MERIDIAN_V4_FACTORY_ABI,
                    functionName: "launches",
                    args: [BigInt(i)],
                  });
                  const tokenAddr = rec[0] as Address;
                  const quoteToken = rec[1] as Address;
                  const poolId = rec[2] as `0x${string}`;
                  const creator = rec[3] as Address;
                  const baseFee = Number(rec[4]);
                  const antiSnipe = Boolean(rec[5]);
                  const socials = String(rec[7] || "");
                  const launchedAt = Number(rec[11] || 0);

                  const poolSlot = keccak256(
                    encodeAbiParameters(
                      [{ type: "bytes32" }, { type: "uint256" }],
                      [poolId, 6n]
                    )
                  );
                  const [name, symbol, totalSupplyWei, imageURI, description, burnedWei, swapCount, slot0Word] =
                    await Promise.all([
                      publicClient.readContract({ address: tokenAddr, abi: V4_TOKEN_META_ABI, functionName: "name" }).catch(() => "V4 Token"),
                      publicClient.readContract({ address: tokenAddr, abi: V4_TOKEN_META_ABI, functionName: "symbol" }).catch(() => "V4"),
                      publicClient.readContract({ address: tokenAddr, abi: V4_TOKEN_META_ABI, functionName: "totalSupply" }).catch(() => 1_000_000_000n * 10n ** 18n),
                      publicClient.readContract({ address: tokenAddr, abi: V4_TOKEN_META_ABI, functionName: "imageURI" }).catch(() => ""),
                      publicClient.readContract({ address: tokenAddr, abi: V4_TOKEN_META_ABI, functionName: "description" }).catch(() => ""),
                      publicClient.readContract({ address: tokenAddr, abi: V4_TOKEN_META_ABI, functionName: "balanceOf", args: [DEAD_ADDRESS] }).catch(() => 0n),
                      publicClient.readContract({ address: MERIDIAN_V4_ADDRESSES.hook, abi: MERIDIAN_V4_HOOK_ABI, functionName: "poolSwapCount", args: [poolId] }).catch(() => 0n),
                      publicClient.readContract({ address: MERIDIAN_V4_ADDRESSES.poolManager, abi: V4_EXTSLOAD_ABI, functionName: "extsload", args: [poolSlot] }).catch(() => "0x0" as `0x${string}`),
                    ]);

                  const isEthQuote = quoteToken === zeroAddress;
                  const ethAnchor = hydratedAnchors.find((a) => a.symbol === "ETH");
                  const quoteAnchor = isEthQuote
                    ? ethAnchor
                    : anchorByAddr.get(quoteToken.toLowerCase());
                  const anchorSymbol = isEthQuote ? "ETH" : quoteAnchor?.symbol ?? "ETH";
                  const quoteDecimals = isEthQuote
                    ? 18
                    : quoteAnchor?.decimals ?? getAnchorDecimals(anchorSymbol);
                  const anchorPriceUsd = quoteAnchor?.priceUsd ?? ethAnchor?.priceUsd ?? 2500;
                  const totalSupply = Number(formatEther(totalSupplyWei)) || 1_000_000_000;

                  // Decode live sqrtPriceX96 from PoolManager slot0 (low 160 bits)
                  const v4SqrtPriceX96 = BigInt(slot0Word) & ((1n << 160n) - 1n);
                  const liveSpotAnchor =
                    v4SqrtPriceX96 > 0n
                      ? sqrtPriceX96ToAnchorPrice(
                          v4SqrtPriceX96,
                          tokenAddr,
                          isEthQuote ? zeroAddress : quoteToken,
                          quoteDecimals
                        )
                      : 0;
                  const dexStats = dexStatsByPool.get(poolId.toLowerCase());
                  const priceUsd =
                    dexStats && dexStats.priceUsd > 0
                      ? dexStats.priceUsd
                      : liveSpotAnchor * anchorPriceUsd;
                  const fdvUsd =
                    dexStats && dexStats.fdvUsd > 0 ? dexStats.fdvUsd : priceUsd * totalSupply;

                  return {
                    address: tokenAddr,
                    pool: MERIDIAN_V4_ADDRESSES.poolManager,
                    anchorToken: isEthQuote ? (ethAnchor?.address ?? zeroAddress) : quoteToken,
                    anchorSymbol,
                    creator,
                    name,
                    symbol,
                    imageURI,
                    description,
                    socials,
                    createdAt: launchedAt,
                    totalSupply,
                    tradeFeeBps: Math.max(1, Math.round(baseFee / 100)),
                    feeMode: 1,
                    antiSnipe,
                    spotPriceAnchor: anchorPriceUsd > 0 ? priceUsd / anchorPriceUsd : liveSpotAnchor,
                    anchorPriceUsd,
                    priceUsd,
                    fdvUsd,
                    volume24hUsd: dexStats?.volume24hUsd ?? 0,
                    totalTokensBurned: Number(formatEther(burnedWei)),
                    claimedFeesUsd: 0,
                    unclaimedFeesUsd: 0,
                    unclaimedBurnTokens: 0,
                    tradeCount: Math.max(Number(swapCount), dexStats?.tradeCount ?? 0),
                    isLive: true,
                    isV4: true,
                    v4PoolId: poolId,
                  } as TokenItem;
                })
              );
              v4Tokens = v4RawList.filter((tk) => !HIDDEN_TOKENS.has(tk.address.toLowerCase()));
            } catch {
              // ignore transient V4 RPC errors
            }
          }

          const seenAddrs = new Set(v4Tokens.map((tk) => tk.address.toLowerCase()));
          const mergedTokens = [
            ...v4Tokens,
            ...enrichedTokens.filter((tk) => !seenAddrs.has(tk.address.toLowerCase())),
          ];

          writeCache(selectedChainId, {
            anchors: hydratedAnchors,
            tokens: mergedTokens,
            vaults: enrichedVaults,
            updatedAt: Date.now(),
          });
        } catch (err) {
          console.error("Failed to fetch on-chain data:", err);
        } finally {
          inflightByChain.delete(selectedChainId);
          setLoading(false);
        }
      })();

      inflightByChain.set(selectedChainId, job);
      await job;
    },
    [isDeployed, deployment, publicClient, selectedChainId]
  );

  useEffect(() => {
    void fetchFresh(false);
    const id = setInterval(() => {
      if (document.visibilityState === "visible") void fetchFresh(false);
    }, 15_000);
    return () => clearInterval(id);
  }, [fetchFresh]);

  const refresh = useCallback(() => fetchFresh(true), [fetchFresh]);

  const current = memCache.get(selectedChainId);
  const anchors = current?.anchors ?? (deployment ? Object.values(deployment.anchors) : []);
  const tokens = current?.tokens ?? [];
  const vaults = current?.vaults ?? [];

  return { anchors, tokens, vaults, loading: loading && !current, isDeployed, refresh };
}
