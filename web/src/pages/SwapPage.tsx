import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowDownUp,
  ChevronDown,
  Settings2,
  Search,
  X,
  Loader2,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  Globe,
  Wallet,
} from "lucide-react";
import { encodePacked, formatUnits, isAddress, parseUnits, type Address } from "viem";
import { useLaunchpadData, useDeployment } from "../hooks/useLaunchpadData";
import { useWallet } from "../context/WalletContext";
import { useLanguage } from "../context/LanguageContext";
import { BridgePanel } from "../components/BridgePanel";
import {
  ANCHOR_TOKEN_ABI,
  WETH_ABI,
  UNISWAP_V3_QUOTER_ABI,
  UNISWAP_V3_ROUTER_ABI,
} from "../config/abis";
import { getStockMeta, getAnchorDecimals } from "../config/stocks";
import { StockBadge, TokenAvatar, formatUsd } from "../components/Brand";
import { getChainById } from "../config/chains";

interface SwapToken {
  address: Address;
  symbol: string;
  displaySymbol: string;
  name: string;
  decimals: number;
  priceUsd: number;
  category: "stock" | "crypto" | "launchpad";
  isNativeEth?: boolean;
  imageURI?: string;
}

interface RouteQuote {
  kind: "v3" | "aggregator";
  amountOutWei: bigint;
  hops: number;
  fee?: number;
  path?: `0x${string}`;
  routeLabel: string;
  approvalAddress?: Address;
  txRequest?: {
    to: Address;
    data: `0x${string}`;
    value: bigint;
  };
}

const ZERO_ADDR = "0x0000000000000000000000000000000000000000" as Address;
const DUMMY_QUOTER_ADDR = "0xe4B16f03F5bBEBBffE1a56aB4F38dFc3eCe3370a" as Address;
const WETH_ADDR = "0x4200000000000000000000000000000000000006" as Address;
const USDC_ADDR = "0x2D270e6886d130D724215A266106e6832161EAEd" as Address;
const FEE_TIERS = [100, 500, 3000, 10000] as const;

function fmtFee(fee: number) {
  return `${(fee / 10000).toFixed(fee < 1000 ? 2 : 1).replace(/\.0$/, "")}%`;
}

function formatTrunc(raw: bigint, decimals: number, maxFrac = 6): string {
  const full = formatUnits(raw, decimals);
  const [w, f = ""] = full.split(".");
  const cut = f.slice(0, maxFrac).replace(/0+$/, "");
  return cut ? `${w}.${cut}` : w;
}

export function SwapPage({ initialMode = "swap" }: { initialMode?: "swap" | "bridge" }) {
  const { anchors, tokens, refresh } = useLaunchpadData();
  const { deployment } = useDeployment();
  const { t } = useLanguage();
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

  const [activeMode, setActiveMode] = useState<"swap" | "bridge">(initialMode);
  useEffect(() => {
    setActiveMode(initialMode);
  }, [initialMode]);

  const [discoveredTokens, setDiscoveredTokens] = useState<SwapToken[]>([]);
  const [heldBalances, setHeldBalances] = useState<Record<string, bigint>>({});

  const activeChain = getChainById(selectedChainId);

  // Build unified token list: ETH (native), all verified Ink anchors, MERIDIAN launchpad tokens, and wallet-discovered ERC-20s
  const allSwapTokens = useMemo<SwapToken[]>(() => {
    const list: SwapToken[] = [];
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
        priceUsd: a.priceUsd || meta.priceUsd || 0,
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
        priceUsd: tk.priceUsd || 0,
        category: "launchpad",
        imageURI: tk.imageURI,
      });
    }

    for (const dt of discoveredTokens) {
      const lower = dt.address.toLowerCase();
      if (seen.has(lower)) continue;
      seen.add(lower);
      list.push(dt);
    }
    return list;
  }, [anchors, tokens, discoveredTokens]);

  const [inAddr, setInAddr] = useState<string>(WETH_ADDR);
  const [outAddr, setOutAddr] = useState<string>("0xa8ddb5Cd96b5222AFe198316E9A57CAA642850D5"); // wNVDAx default
  const [amountIn, setAmountIn] = useState<string>("");
  const [slippagePct, setSlippagePct] = useState<number>(1);
  const [showSettings, setShowSettings] = useState(false);

  const [pickerSide, setPickerSide] = useState<"in" | "out" | null>(null);
  const [pickerSearch, setPickerSearch] = useState("");
  const [pickerTab, setPickerTab] = useState<"all" | "held" | "stock" | "crypto" | "launchpad">("all");

  const [balInRaw, setBalInRaw] = useState<bigint>(0n);
  const [balOutRaw, setBalOutRaw] = useState<bigint>(0n);

  const [quoting, setQuoting] = useState(false);
  const [route, setRoute] = useState<RouteQuote | null>(null);
  const [quoteErr, setQuoteErr] = useState<string | null>(null);

  const [swapping, setSwapping] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [txError, setTxError] = useState<string | null>(null);
  const [lastTxHash, setLastTxHash] = useState<string | null>(null);

  const tokenIn = useMemo(
    () => allSwapTokens.find((t) => t.address.toLowerCase() === inAddr.toLowerCase()) ?? allSwapTokens[0],
    [allSwapTokens, inAddr]
  );
  const tokenOut = useMemo(
    () =>
      allSwapTokens.find((t) => t.address.toLowerCase() === outAddr.toLowerCase()) ??
      allSwapTokens[1] ??
      allSwapTokens[0],
    [allSwapTokens, outAddr]
  );

  // Live balances for tokenIn & tokenOut
  useEffect(() => {
    if (!userAddress || !tokenIn || !tokenOut) {
      setBalInRaw(0n);
      setBalOutRaw(0n);
      return;
    }
    let cancelled = false;
    const readBal = async (tok: SwapToken): Promise<bigint> => {
      try {
        const erc = (await publicClient.readContract({
          address: tok.address,
          abi: ANCHOR_TOKEN_ABI,
          functionName: "balanceOf",
          args: [userAddress],
        })) as bigint;
        if (tok.isNativeEth) {
          const nat = await publicClient.getBalance({ address: userAddress });
          return erc + nat;
        }
        return erc;
      } catch {
        return 0n;
      }
    };
    (async () => {
      const [bIn, bOut] = await Promise.all([readBal(tokenIn), readBal(tokenOut)]);
      if (!cancelled) {
        setBalInRaw(bIn);
        setBalOutRaw(bOut);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userAddress, tokenIn, tokenOut, publicClient, lastTxHash]);

  // Auto-detect ALL held tokens in connected wallet (on-chain Multicall3 + Ink Blockscout discovery)
  useEffect(() => {
    if (!userAddress) {
      setHeldBalances({});
      setDiscoveredTokens([]);
      return;
    }
    let cancelled = false;
    (async () => {
      const nextMap: Record<string, bigint> = {};
      try {
        const [natBal, mcRes] = await Promise.all([
          publicClient.getBalance({ address: userAddress }).catch(() => 0n),
          publicClient
            .multicall({
              contracts: allSwapTokens.map((tok) => ({
                address: tok.address,
                abi: ANCHOR_TOKEN_ABI,
                functionName: "balanceOf" as const,
                args: [userAddress] as const,
              })),
              allowFailure: true,
            })
            .catch(() => []),
        ]);

        for (let i = 0; i < allSwapTokens.length; i++) {
          const tok = allSwapTokens[i];
          const res = (mcRes as any)[i];
          const ercBal = res?.status === "success" && typeof res.result === "bigint" ? res.result : 0n;
          const total = tok.isNativeEth ? ercBal + natBal : ercBal;
          if (total > 0n) nextMap[tok.address.toLowerCase()] = total;
        }
      } catch {}

      // Also auto-discover any other ERC-20 tokens held on Ink Mainnet via Blockscout
      const extra: SwapToken[] = [];
      if (selectedChainId === 57073) {
        try {
          const resp = await fetch(
            `https://explorer.inkonchain.com/api/v2/addresses/${userAddress}/tokens?type=ERC-20`
          );
          if (resp.ok) {
            const json = await resp.json();
            const items = Array.isArray(json?.items) ? json.items : [];
            const known = new Set(allSwapTokens.map((x) => x.address.toLowerCase()));
            for (const it of items) {
              const addr = it?.token?.address || it?.token?.address_hash;
              const valStr = it?.value;
              if (!addr || !isAddress(addr) || !valStr) continue;
              const bal = BigInt(valStr);
              if (bal <= 0n) continue;
              const lower = addr.toLowerCase();
              nextMap[lower] = bal;
              if (!known.has(lower)) {
                known.add(lower);
                const sym = String(it?.token?.symbol || "TOKEN").slice(0, 12);
                const nm = String(it?.token?.name || sym).slice(0, 32);
                const dec = Number(it?.token?.decimals || 18);
                extra.push({
                  address: addr as Address,
                  symbol: sym,
                  displaySymbol: sym,
                  name: nm,
                  decimals: Number.isFinite(dec) ? dec : 18,
                  priceUsd: Number(it?.token?.exchange_rate || 0) || 0,
                  category: "launchpad",
                  imageURI: it?.token?.icon_url || undefined,
                });
              }
            }
          }
        } catch {}
      }

      if (!cancelled) {
        setHeldBalances(nextMap);
        if (extra.length > 0) setDiscoveredTokens(extra);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [userAddress, publicClient, selectedChainId, anchors.length, tokens.length, lastTxHash]);

  // Best-route Uniswap V4 quoting (1-hop across 4 fee tiers + 2-hop via WETH or USDC)
  useEffect(() => {
    const quoter = deployment?.uniswapV3?.quoterV2;
    const amtNum = Number(amountIn);
    if (!quoter || !tokenIn || !tokenOut || !amtNum || amtNum <= 0) {
      setRoute(null);
      setQuoteErr(null);
      setQuoting(false);
      return;
    }
    if (tokenIn.address.toLowerCase() === tokenOut.address.toLowerCase()) {
      setRoute(null);
      setQuoteErr("Select two different tokens");
      setQuoting(false);
      return;
    }

    let cancelled = false;
    let amtWei: bigint;
    try {
      amtWei = parseUnits(amountIn, tokenIn.decimals);
      if (amtWei <= 0n) {
        setRoute(null);
        return;
      }
    } catch {
      setRoute(null);
      return;
    }

    setQuoting(true);
    setQuoteErr(null);

    const timer = setTimeout(async () => {
      try {
        const candidates: Promise<RouteQuote | null>[] = [];

        // 1) Direct 1-hop across all 4 Uniswap V4 fee tiers
        for (const fee of FEE_TIERS) {
          candidates.push(
            publicClient
              .simulateContract({
                address: quoter,
                abi: UNISWAP_V3_QUOTER_ABI,
                functionName: "quoteExactInputSingle",
                args: [
                  {
                    tokenIn: tokenIn.address,
                    tokenOut: tokenOut.address,
                    amountIn: amtWei,
                    fee,
                    sqrtPriceLimitX96: 0n,
                  },
                ],
              })
              .then((res) => {
                const out = (res.result as readonly [bigint, bigint, number, bigint])[0];
                if (out <= 0n) return null;
                return {
                  kind: "v3",
                  amountOutWei: out,
                  hops: 1,
                  fee,
                  routeLabel: `Ink DEX · ${fmtFee(fee)} direct`,
                } as RouteQuote;
              })
              .catch(() => null)
          );
        }

        // 2) 2-hop via WETH or USDC (for xStock <-> xStock, USDC <-> MERIDIAN token, ETH <-> xStock)
        const bridges: { addr: Address; sym: string }[] = [
          { addr: WETH_ADDR, sym: "ETH" },
          { addr: USDC_ADDR, sym: "USDC" },
        ];
        // Also if either token is a launchpad token paired to a specific anchor, include its anchor as bridge
        const lpIn = tokens.find((t) => t.address.toLowerCase() === tokenIn.address.toLowerCase());
        const lpOut = tokens.find((t) => t.address.toLowerCase() === tokenOut.address.toLowerCase());
        if (lpIn && !bridges.some((b) => b.addr.toLowerCase() === lpIn.anchorToken.toLowerCase())) {
          bridges.push({ addr: lpIn.anchorToken, sym: lpIn.anchorSymbol });
        }
        if (lpOut && !bridges.some((b) => b.addr.toLowerCase() === lpOut.anchorToken.toLowerCase())) {
          bridges.push({ addr: lpOut.anchorToken, sym: lpOut.anchorSymbol });
        }

        const hopFees = [
          [500, 3000],
          [3000, 500],
          [3000, 3000],
          [500, 10000],
          [3000, 10000],
          [10000, 3000],
          [10000, 500],
          [10000, 10000],
        ] as const;

        for (const br of bridges) {
          if (
            br.addr.toLowerCase() === tokenIn.address.toLowerCase() ||
            br.addr.toLowerCase() === tokenOut.address.toLowerCase()
          ) {
            continue;
          }
          for (const [f1, f2] of hopFees) {
            const path = encodePacked(
              ["address", "uint24", "address", "uint24", "address"],
              [tokenIn.address, f1, br.addr, f2, tokenOut.address]
            );
            candidates.push(
              publicClient
                .simulateContract({
                  address: quoter,
                  abi: UNISWAP_V3_QUOTER_ABI,
                  functionName: "quoteExactInput",
                  args: [path, amtWei],
                })
                .then((res) => {
                  const out = (res.result as readonly [bigint, readonly bigint[], readonly number[], bigint])[0];
                  if (out <= 0n) return null;
                  return {
                    kind: "v3",
                    amountOutWei: out,
                    hops: 2,
                    path,
                    routeLabel: `${tokenIn.displaySymbol} → ${br.sym} → ${tokenOut.displaySymbol}`,
                  } as RouteQuote;
                })
                .catch(() => null)
            );
          }
        }

        // 3) Ink DEX Aggregator (routes Uniswap V4 xStocks, Velodrome, Calamari, Nordstern + V3)
        const lifiFrom = tokenIn.isNativeEth ? ZERO_ADDR : tokenIn.address;
        const lifiTo = tokenOut.isNativeEth ? ZERO_ADDR : tokenOut.address;
        const lifiSender = userAddress || DUMMY_QUOTER_ADDR;
        const lifiUrl = `https://li.quest/v1/quote?fromChain=57073&toChain=57073&fromToken=${lifiFrom}&toToken=${lifiTo}&fromAmount=${amtWei.toString()}&fromAddress=${lifiSender}&slippage=${(
          slippagePct / 100
        ).toFixed(4)}`;
        candidates.push(
          fetch(lifiUrl)
            .then((r) => (r.ok ? r.json() : null))
            .then((j) => {
              const outStr = j?.estimate?.toAmount;
              const tx = j?.transactionRequest;
              if (!outStr || !tx?.to || !tx?.data) return null;
              const outWei = BigInt(outStr);
              if (outWei <= 0n) return null;
              const toolName = j?.toolDetails?.name || "Ink Aggregator";
              return {
                kind: "aggregator",
                amountOutWei: outWei,
                hops: 1,
                routeLabel: `${toolName} · Uniswap V4 · Ink DEX`,
                approvalAddress: j?.estimate?.approvalAddress as Address | undefined,
                txRequest: {
                  to: tx.to as Address,
                  data: tx.data as `0x${string}`,
                  value: tx.value ? BigInt(tx.value) : 0n,
                },
              } as RouteQuote;
            })
            .catch(() => null)
        );

        const results = await Promise.all(candidates);
        if (cancelled) return;

        let best: RouteQuote | null = null;
        for (const r of results) {
          if (r && (!best || r.amountOutWei > best.amountOutWei)) {
            best = r;
          }
        }
        if (best) {
          setRoute(best);
          setQuoteErr(null);
        } else {
          setRoute(null);
          setQuoteErr("No Ink DEX liquidity route found for this pair.");
        }
      } catch {
        if (!cancelled) {
          setRoute(null);
          setQuoteErr("Unable to quote this pair right now.");
        }
      } finally {
        if (!cancelled) setQuoting(false);
      }
    }, 280);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [amountIn, tokenIn, tokenOut, deployment?.uniswapV3?.quoterV2, publicClient, tokens, userAddress, slippagePct]);

  const handleFlip = () => {
    const prevIn = inAddr;
    setInAddr(outAddr);
    setOutAddr(prevIn);
    setAmountIn("");
    setRoute(null);
    setQuoteErr(null);
    setTxError(null);
    setStatusMsg(null);
  };

  const setPctAmount = (pct: number) => {
    if (!tokenIn || balInRaw <= 0n) return;
    let base = balInRaw;
    // Keep 0.0005 ETH gas reserve when clicking MAX on native ETH
    if (tokenIn.isNativeEth && pct >= 1) {
      const reserve = parseUnits("0.0005", 18);
      base = balInRaw > reserve ? balInRaw - reserve : 0n;
    }
    const part = pct >= 1 ? base : (base * BigInt(Math.round(pct * 10000))) / 10000n;
    setAmountIn(formatTrunc(part, tokenIn.decimals, 6));
  };

  const handleSwap = async () => {
    setTxError(null);
    setStatusMsg(null);
    setLastTxHash(null);

    if (!isConnected || !walletClient || !userAddress) {
      setShowConnectModal(true);
      return;
    }
    const router = deployment?.uniswapV3?.swapRouter;
    if (!router || !tokenIn || !tokenOut || !route) return;

    setSwapping(true);
    try {
      if (chainId !== selectedChainId) {
        setStatusMsg(`Switching to ${activeChain.name}...`);
        await switchChain(selectedChainId);
      }

      let amtInWei = parseUnits(amountIn, tokenIn.decimals);
      if (amtInWei <= 0n) throw new Error("Enter a valid amount");

      let swapHash: `0x${string}`;

      if (route.kind === "aggregator") {
        // Fetch fresh calldata bound to the connected userAddress right before sending
        const lifiFrom = tokenIn.isNativeEth ? ZERO_ADDR : tokenIn.address;
        const lifiTo = tokenOut.isNativeEth ? ZERO_ADDR : tokenOut.address;
        setStatusMsg(`Preparing best Ink route (${route.routeLabel})...`);
        const freshRes = await fetch(
          `https://li.quest/v1/quote?fromChain=57073&toChain=57073&fromToken=${lifiFrom}&toToken=${lifiTo}&fromAmount=${amtInWei.toString()}&fromAddress=${userAddress}&slippage=${(
            slippagePct / 100
          ).toFixed(4)}`
        );
        if (!freshRes.ok) throw new Error("Could not refresh swap route. Please try again.");
        const freshJson = await freshRes.json();
        const txReq = freshJson?.transactionRequest;
        const approvalAddr = freshJson?.estimate?.approvalAddress as Address | undefined;
        if (!txReq?.to || !txReq?.data) throw new Error("Invalid route transaction data.");

        if (!tokenIn.isNativeEth && approvalAddr && approvalAddr !== ZERO_ADDR) {
          const liveBal = (await publicClient.readContract({
            address: tokenIn.address,
            abi: ANCHOR_TOKEN_ABI,
            functionName: "balanceOf",
            args: [userAddress],
          })) as bigint;
          if (amtInWei > liveBal) {
            throw new Error(
              `Insufficient ${tokenIn.displaySymbol} balance (${formatTrunc(liveBal, tokenIn.decimals, 6)} available).`
            );
          }
          const allowance = (await publicClient.readContract({
            address: tokenIn.address,
            abi: ANCHOR_TOKEN_ABI,
            functionName: "allowance",
            args: [userAddress, approvalAddr],
          })) as bigint;
          if (allowance < amtInWei) {
            setStatusMsg(`Approving ${tokenIn.displaySymbol}...`);
            const appHash = await walletClient.writeContract({
              address: tokenIn.address,
              abi: ANCHOR_TOKEN_ABI,
              functionName: "approve",
              args: [approvalAddr, amtInWei],
              chain: walletClient.chain,
              account: walletClient.account!,
            });
            await publicClient.waitForTransactionReceipt({ hash: appHash });
          }
        }

        setStatusMsg(`Swapping ${amountIn} ${tokenIn.displaySymbol} → ${tokenOut.displaySymbol}...`);
        swapHash = await walletClient.sendTransaction({
          to: txReq.to as Address,
          data: txReq.data as `0x${string}`,
          value: txReq.value ? BigInt(txReq.value) : 0n,
          chain: walletClient.chain,
          account: walletClient.account!,
        });
      } else {
        // Direct Uniswap V4 Router path (1-hop or 2-hop)
        if (tokenIn.isNativeEth) {
          const [wethBal, natBal] = await Promise.all([
            publicClient.readContract({
              address: WETH_ADDR,
              abi: WETH_ABI,
              functionName: "balanceOf",
              args: [userAddress],
            }) as Promise<bigint>,
            publicClient.getBalance({ address: userAddress }),
          ]);
          if (amtInWei > wethBal + natBal) {
            throw new Error(`Insufficient ETH balance.`);
          }
          if (wethBal < amtInWei) {
            const wrapNeeded = amtInWei - wethBal;
            setStatusMsg(`Wrapping ${formatTrunc(wrapNeeded, 18, 5)} ETH → WETH...`);
            const wrapHash = await walletClient.writeContract({
              address: WETH_ADDR,
              abi: WETH_ABI,
              functionName: "deposit",
              value: wrapNeeded,
              chain: walletClient.chain,
              account: walletClient.account!,
            });
            await publicClient.waitForTransactionReceipt({ hash: wrapHash });
          }
        } else {
          const liveBal = (await publicClient.readContract({
            address: tokenIn.address,
            abi: ANCHOR_TOKEN_ABI,
            functionName: "balanceOf",
            args: [userAddress],
          })) as bigint;
          if (amtInWei > liveBal) {
            if (liveBal > 0n && amtInWei - liveBal <= liveBal / 500n) {
              amtInWei = liveBal;
            } else {
              throw new Error(
                `Insufficient ${tokenIn.displaySymbol} balance (${formatTrunc(liveBal, tokenIn.decimals, 6)} available).`
              );
            }
          }
        }

        const allowance = (await publicClient.readContract({
          address: tokenIn.address,
          abi: ANCHOR_TOKEN_ABI,
          functionName: "allowance",
          args: [userAddress, router],
        })) as bigint;

        if (allowance < amtInWei) {
          setStatusMsg(`Approving ${tokenIn.displaySymbol}...`);
          const appHash = await walletClient.writeContract({
            address: tokenIn.address,
            abi: ANCHOR_TOKEN_ABI,
            functionName: "approve",
            args: [router, amtInWei],
            chain: walletClient.chain,
            account: walletClient.account!,
          });
          await publicClient.waitForTransactionReceipt({ hash: appHash });
        }

        const minOut = (route.amountOutWei * BigInt(Math.round((100 - slippagePct) * 100))) / 10000n;
        setStatusMsg(`Swapping ${amountIn} ${tokenIn.displaySymbol} → ${tokenOut.displaySymbol}...`);

        if (route.hops === 1 && route.fee) {
          swapHash = await walletClient.writeContract({
            address: router,
            abi: UNISWAP_V3_ROUTER_ABI,
            functionName: "exactInputSingle",
            args: [
              {
                tokenIn: tokenIn.address,
                tokenOut: tokenOut.address,
                fee: route.fee,
                recipient: userAddress,
                amountIn: amtInWei,
                amountOutMinimum: minOut,
                sqrtPriceLimitX96: 0n,
              },
            ],
            chain: walletClient.chain,
            account: walletClient.account!,
          });
        } else if (route.path) {
          swapHash = await walletClient.writeContract({
            address: router,
            abi: UNISWAP_V3_ROUTER_ABI,
            functionName: "exactInput",
            args: [
              {
                path: route.path,
                recipient: userAddress,
                amountIn: amtInWei,
                amountOutMinimum: minOut,
              },
            ],
            chain: walletClient.chain,
            account: walletClient.account!,
          });
        } else {
          throw new Error("Invalid route");
        }
      }

      const receipt = await publicClient.waitForTransactionReceipt({ hash: swapHash });
      if (receipt.status === "reverted") {
        throw new Error("Swap transaction reverted on-chain. Try higher slippage.");
      }

      setLastTxHash(swapHash);
      setStatusMsg(`Swapped ${amountIn} ${tokenIn.displaySymbol} → ${tokenOut.displaySymbol}!`);
      setAmountIn("");
      setRoute(null);
      await refresh();
    } catch (e: any) {
      setStatusMsg(null);
      setTxError(e?.shortMessage || e?.message || "Swap failed");
    } finally {
      setSwapping(false);
    }
  };

  const outFormatted =
    route && tokenOut ? formatTrunc(route.amountOutWei, tokenOut.decimals, 6) : "";
  const inUsd = tokenIn && Number(amountIn) > 0 ? Number(amountIn) * tokenIn.priceUsd : 0;
  const outUsd =
    route && tokenOut ? Number(formatUnits(route.amountOutWei, tokenOut.decimals)) * tokenOut.priceUsd : 0;

  const rateText = useMemo(() => {
    if (!route || !tokenIn || !tokenOut || !Number(amountIn)) return null;
    const outNum = Number(formatUnits(route.amountOutWei, tokenOut.decimals));
    const ratio = outNum / Number(amountIn);
    if (!Number.isFinite(ratio) || ratio <= 0) return null;
    return `1 ${tokenIn.displaySymbol} ≈ ${ratio < 0.001 ? ratio.toExponential(2) : ratio.toFixed(4)} ${tokenOut.displaySymbol}`;
  }, [route, tokenIn, tokenOut, amountIn]);

  const heldTokensList = useMemo(() => {
    return allSwapTokens
      .filter((tok) => (heldBalances[tok.address.toLowerCase()] ?? 0n) > 0n)
      .sort((a, b) => {
        const ba = Number(formatUnits(heldBalances[a.address.toLowerCase()] ?? 0n, a.decimals));
        const bb = Number(formatUnits(heldBalances[b.address.toLowerCase()] ?? 0n, b.decimals));
        const ua = ba * (a.priceUsd || 0);
        const ub = bb * (b.priceUsd || 0);
        if (ub !== ua) return ub - ua;
        return bb - ba;
      });
  }, [allSwapTokens, heldBalances]);

  const filteredPickerTokens = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    const list = allSwapTokens.filter((tok) => {
      const bal = heldBalances[tok.address.toLowerCase()] ?? 0n;
      if (pickerTab === "held" && bal <= 0n) return false;
      if (pickerTab !== "all" && pickerTab !== "held" && tok.category !== pickerTab) return false;
      if (!q) return true;
      return (
        tok.symbol.toLowerCase().includes(q) ||
        tok.displaySymbol.toLowerCase().includes(q) ||
        tok.name.toLowerCase().includes(q) ||
        tok.address.toLowerCase().includes(q)
      );
    });
    return list.sort((a, b) => {
      const ha = (heldBalances[a.address.toLowerCase()] ?? 0n) > 0n ? 1 : 0;
      const hb = (heldBalances[b.address.toLowerCase()] ?? 0n) > 0n ? 1 : 0;
      if (hb !== ha) return hb - ha;
      if (ha && hb) {
        const ua = Number(formatUnits(heldBalances[a.address.toLowerCase()] ?? 0n, a.decimals)) * (a.priceUsd || 0);
        const ub = Number(formatUnits(heldBalances[b.address.toLowerCase()] ?? 0n, b.decimals)) * (b.priceUsd || 0);
        if (ub !== ua) return ub - ua;
      }
      return 0;
    });
  }, [allSwapTokens, heldBalances, pickerSearch, pickerTab]);

  const renderTokenBadge = (tok?: SwapToken, size: "sm" | "md" = "md") => {
    if (!tok) return null;
    if (tok.category === "launchpad") {
      return (
        <TokenAvatar
          symbol={tok.symbol}
          imageURI={tok.imageURI}
          size={size === "sm" ? "sm" : "sm"}
        />
      );
    }
    return <StockBadge symbol={tok.symbol} size={size === "sm" ? "sm" : "sm"} />;
  };

  return (
    <main className="w-full max-w-xl mx-auto px-4 sm:px-6 pt-8 pb-16 space-y-6">
      {/* Header */}
      <header className="text-center space-y-2.5">
        <div className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
          <img src="/logos/ink.svg" alt="Ink" className="w-3.5 h-3.5 rounded-full" />
          {activeMode === "bridge"
            ? t("16+ EVM Chains ↔ Ink Mainnet · Relay Instant", "16+ 条公链 ↔ Ink 主网 · Relay 极速跨链")
            : t("Uniswap V4 & Ink DEX Router · Ink Mainnet", "Uniswap V4 & Ink DEX 路由 · Ink 主网")}
        </div>
        <h1 className="font-serif text-4xl sm:text-5xl text-[#0B0D12] leading-tight">
          {activeMode === "bridge" ? (
            <>
              {t("Bridge", "全链跨链")}{" "}
              <em className="italic text-[#059669]">{t("any chain", "直达 Ink")}</em>
            </>
          ) : (
            <>
              {t("Swap", "极速")}{" "}
              <em className="italic text-[#059669]">{t("instantly", "兑换")}</em>
            </>
          )}
        </h1>

        {/* Swap | Bridge Mode Toggle */}
        <div className="pt-1 flex justify-center">
          <div className="inline-flex items-center gap-1 p-1 rounded-full bg-white border border-[#E2E4EA] shadow-2xs">
            <button
              type="button"
              onClick={() => setActiveMode("swap")}
              className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-semibold transition ${
                activeMode === "swap"
                  ? "bg-[#0B0D12] text-white"
                  : "text-[#525866] hover:text-[#0B0D12]"
              }`}
            >
              <ArrowDownUp className="w-3.5 h-3.5" />
              {t("Swap", "兑换")}
            </button>
            <button
              type="button"
              onClick={() => setActiveMode("bridge")}
              className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-semibold transition ${
                activeMode === "bridge"
                  ? "bg-[#0B0D12] text-white"
                  : "text-[#525866] hover:text-[#0B0D12]"
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              {t("Bridge All-Chain", "全链跨链桥")}
            </button>
          </div>
        </div>
      </header>

      {/* Auto-Detected Held Wallet Tokens Strip (in Swap mode) */}
      {activeMode === "swap" && isConnected && heldTokensList.length > 0 && (
        <div className="rounded-2xl bg-white border border-[#E2E4EA] px-3.5 py-2.5 space-y-2">
          <div className="flex items-center justify-between text-[11px] text-[#6B7280]">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#0B0D12]">
              <Wallet className="w-3 h-3 text-emerald-600" />
              {t("Detected in your wallet", "检测到钱包持有代币")} ({heldTokensList.length})
            </span>
            <span>{t("Tap to sell", "点击快速卖出")}</span>
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {heldTokensList.slice(0, 10).map((tok) => {
              const raw = heldBalances[tok.address.toLowerCase()] ?? 0n;
              const isActive = inAddr.toLowerCase() === tok.address.toLowerCase();
              return (
                <button
                  key={tok.address}
                  type="button"
                  onClick={() => {
                    if (tok.address.toLowerCase() === outAddr.toLowerCase()) {
                      setOutAddr(inAddr);
                    }
                    setInAddr(tok.address);
                    setTxError(null);
                  }}
                  className={`shrink-0 inline-flex items-center gap-1.5 pl-1.5 pr-2.5 py-1 rounded-full text-[11px] font-mono border transition ${
                    isActive
                      ? "bg-[#0B0D12] text-white border-[#0B0D12]"
                      : "bg-[#F8F9FA] text-[#0B0D12] border-[#E6E7EC] hover:border-[#0B0D12]/40"
                  }`}
                >
                  <span className="scale-75 origin-center -my-1 -ml-0.5 flex items-center">
                    {renderTokenBadge(tok, "sm")}
                  </span>
                  <span className="font-semibold">{tok.displaySymbol}</span>
                  <span className="opacity-75">{formatTrunc(raw, tok.decimals, 4)}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {activeMode === "bridge" ? (
        <BridgePanel />
      ) : (
      <>
      {/* Main Uniswap-Style Swap Card */}
      <section className="swiss-card rounded-3xl p-4 sm:p-5 space-y-2 shadow-sm">
        {/* Card Header + Slippage */}
        <div className="flex items-center justify-between px-1 pb-1">
          <span className="text-xs font-semibold text-[#0B0D12]">Swap</span>
          <button
            type="button"
            onClick={() => setShowSettings((v) => !v)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#F8F9FA] hover:bg-[#F1F2F6] border border-[#E6E7EC] text-[11px] font-mono text-[#525866] transition"
          >
            <Settings2 className="w-3.5 h-3.5" />
            {slippagePct}%
          </button>
        </div>

        {showSettings && (
          <div className="rounded-2xl bg-[#F8F9FA] border border-[#E6E7EC] p-3 flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#525866]">Max slippage</span>
            <div className="flex items-center gap-1.5">
              {[0.5, 1, 2, 3].map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSlippagePct(s)}
                  className={`px-2.5 py-1 rounded-full text-xs font-mono font-semibold transition ${
                    slippagePct === s
                      ? "bg-[#0B0D12] text-white"
                      : "bg-white border border-[#E2E4EA] text-[#525866] hover:text-[#0B0D12]"
                  }`}
                >
                  {s}%
                </button>
              ))}
            </div>
          </div>
        )}

        {/* SELL / YOU PAY BOX */}
        <div className="rounded-2xl bg-[#F8F9FA] border border-[#E6E7EC] p-4 space-y-3 focus-within:border-[#0B0D12]/30 transition">
          <div className="flex items-center justify-between text-xs text-[#6B7280]">
            <span>Sell</span>
            <span className="font-mono">
              Balance:{" "}
              <strong className="text-[#0B0D12]">
                {tokenIn ? formatTrunc(balInRaw, tokenIn.decimals, 5) : "0"} {tokenIn?.displaySymbol}
              </strong>
            </span>
          </div>

          <div className="flex items-center gap-3">
            <input
              type="number"
              inputMode="decimal"
              min="0"
              step="any"
              placeholder="0"
              value={amountIn}
              onChange={(e) => {
                setAmountIn(e.target.value.replace(",", "."));
                setTxError(null);
              }}
              className="flex-1 min-w-0 bg-transparent text-3xl font-mono font-semibold text-[#0B0D12] placeholder:text-[#B5BBC7] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => {
                setPickerSide("in");
                setPickerSearch("");
                setPickerTab("all");
              }}
              className="shrink-0 inline-flex items-center gap-2 pl-2 pr-3 py-1.5 rounded-full bg-white hover:bg-[#F3F4F6] border border-[#E2E4EA] shadow-2xs transition"
            >
              {renderTokenBadge(tokenIn, "sm")}
              <span className="text-sm font-semibold text-[#0B0D12]">{tokenIn?.displaySymbol}</span>
              <ChevronDown className="w-4 h-4 text-[#525866]" />
            </button>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-mono text-[#8A909E]">
              {inUsd > 0 ? formatUsd(inUsd) : "$0.00"}
            </span>
            <div className="flex items-center gap-1">
              {[
                ["25%", 0.25],
                ["50%", 0.5],
                ["75%", 0.75],
                ["MAX", 1],
              ].map(([lbl, pct]) => (
                <button
                  key={lbl as string}
                  type="button"
                  onClick={() => setPctAmount(pct as number)}
                  className="px-2 py-0.5 rounded-full bg-white border border-[#E2E4EA] hover:border-[#0B0D12]/30 text-[10px] font-mono font-semibold text-[#525866] hover:text-[#0B0D12] transition"
                >
                  {lbl as string}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* FLIP BUTTON */}
        <div className="flex justify-center -my-5 relative z-10">
          <button
            type="button"
            onClick={handleFlip}
            aria-label="Flip tokens"
            className="w-10 h-10 rounded-xl bg-white border-4 border-white ring-1 ring-[#E6E7EC] shadow-xs flex items-center justify-center text-[#0B0D12] hover:bg-[#F3F4F6] hover:rotate-180 transition duration-200"
          >
            <ArrowDownUp className="w-4 h-4" />
          </button>
        </div>

        {/* BUY / YOU RECEIVE BOX */}
        <div className="rounded-2xl bg-[#F8F9FA] border border-[#E6E7EC] p-4 space-y-3">
          <div className="flex items-center justify-between text-xs text-[#6B7280]">
            <span>Buy</span>
            <span className="font-mono">
              Balance:{" "}
              <strong className="text-[#0B0D12]">
                {tokenOut ? formatTrunc(balOutRaw, tokenOut.decimals, 5) : "0"} {tokenOut?.displaySymbol}
              </strong>
            </span>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex-1 min-w-0 text-3xl font-mono font-semibold text-[#0B0D12] truncate">
              {quoting ? (
                <span className="inline-flex items-center gap-2 text-lg text-[#8A909E]">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Quoting...
                </span>
              ) : outFormatted ? (
                outFormatted
              ) : (
                <span className="text-[#B5BBC7]">0</span>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setPickerSide("out");
                setPickerSearch("");
                setPickerTab("all");
              }}
              className="shrink-0 inline-flex items-center gap-2 pl-2 pr-3 py-1.5 rounded-full bg-white hover:bg-[#F3F4F6] border border-[#E2E4EA] shadow-2xs transition"
            >
              {renderTokenBadge(tokenOut, "sm")}
              <span className="text-sm font-semibold text-[#0B0D12]">{tokenOut?.displaySymbol}</span>
              <ChevronDown className="w-4 h-4 text-[#525866]" />
            </button>
          </div>

          <div className="flex items-center justify-between text-xs font-mono text-[#8A909E]">
            <span>{outUsd > 0 ? formatUsd(outUsd) : "$0.00"}</span>
            {route && (
              <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 font-sans font-medium">
                <Sparkles className="w-3 h-3" />
                {route.routeLabel}
              </span>
            )}
          </div>
        </div>

        {/* Route Details */}
        {route && rateText && (
          <div className="rounded-2xl bg-white border border-[#ECEEF2] px-4 py-3 text-xs space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[#6B7280]">Rate</span>
              <span className="font-mono text-[#0B0D12]">{rateText}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#6B7280]">Min received ({slippagePct}% slippage)</span>
              <span className="font-mono text-[#0B0D12]">
                {tokenOut
                  ? formatTrunc(
                      (route.amountOutWei * BigInt(Math.round((100 - slippagePct) * 100))) / 10000n,
                      tokenOut.decimals,
                      6
                    )
                  : "0"}{" "}
                {tokenOut?.displaySymbol}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#6B7280]">Router</span>
              <span className="font-mono text-[#525866]">
                {route.kind === "aggregator" ? route.routeLabel : "Ink DEX Router"}
              </span>
            </div>
          </div>
        )}

        {/* Quote / Status / Error Feedback */}
        {quoteErr && Number(amountIn) > 0 && !quoting && (
          <div className="rounded-2xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-800 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{quoteErr}</span>
          </div>
        )}

        {statusMsg && (
          <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-800 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2">
              {swapping ? <Loader2 className="w-4 h-4 animate-spin shrink-0" /> : <CheckCircle2 className="w-4 h-4 shrink-0" />}
              {statusMsg}
            </span>
            {lastTxHash && (
              <a
                href={`https://explorer.inkonchain.com/tx/${lastTxHash}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-semibold underline shrink-0"
              >
                Tx <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
        )}

        {txError && (
          <div className="rounded-2xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-700 break-words">
            {txError}
          </div>
        )}

        {/* Action Button */}
        <button
          type="button"
          disabled={swapping || (isConnected && (!route || quoting || Number(amountIn) <= 0))}
          onClick={handleSwap}
          className="w-full py-3.5 rounded-2xl swiss-btn-primary text-sm font-semibold disabled:opacity-45 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2"
        >
          {swapping && <Loader2 className="w-4 h-4 animate-spin" />}
          {!isConnected
            ? "Connect wallet to swap"
            : !amountIn || Number(amountIn) <= 0
            ? "Enter an amount"
            : quoting
            ? "Finding best Ink route..."
            : !route
            ? "No route available"
            : `Swap ${tokenIn?.displaySymbol} → ${tokenOut?.displaySymbol}`}
        </button>
      </section>

      {/* Quick Popular Pairs */}
      <div className="flex flex-wrap items-center justify-center gap-2">
        {[
          { label: "ETH → wNVDAx", a: WETH_ADDR, b: "0xa8ddb5Cd96b5222AFe198316E9A57CAA642850D5" },
          { label: "ETH → wTSLAx", a: WETH_ADDR, b: "0xc3FdBe3A68EE5dE461D30415a8165cf9Aefe1171" },
          { label: "ETH → wSPYx", a: WETH_ADDR, b: "0xE7E553Cd128F0011777323A0b44a7b96EA1CB540" },
          { label: "ETH → USDC", a: WETH_ADDR, b: USDC_ADDR },
          { label: "USDC → wMSTRx", a: USDC_ADDR, b: "0x30987adF0B11dc698438a99BA04ec3a1AB2c7EaB" },
        ].map((q) => (
          <button
            key={q.label}
            type="button"
            onClick={() => {
              setInAddr(q.a);
              setOutAddr(q.b);
              setTxError(null);
            }}
            className="px-3 py-1.5 rounded-full bg-white hover:bg-[#F3F4F6] border border-[#E2E4EA] text-xs font-medium text-[#525866] hover:text-[#0B0D12] transition"
          >
            {q.label}
          </button>
        ))}
      </div>

      {/* Token Picker Modal */}
      {pickerSide && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPickerSide(null)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-white border border-[#E2E4EA] shadow-2xl overflow-hidden flex flex-col max-h-[82vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b border-[#ECEEF2] space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-serif text-xl text-[#0B0D12]">Select a token</h2>
                <button
                  type="button"
                  onClick={() => setPickerSide(null)}
                  className="p-1.5 rounded-full text-[#525866] hover:bg-black/5 transition"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="relative">
                <Search className="w-4 h-4 text-[#8A909E] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  autoFocus
                  value={pickerSearch}
                  onChange={(e) => setPickerSearch(e.target.value)}
                  placeholder="Search name, ticker, or 0x address..."
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#F8F9FA] border border-[#E6E7EC] text-sm text-[#0B0D12] placeholder:text-[#8A909E] focus:outline-none focus:border-[#0B0D12]"
                />
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  ["all", t("All", "全部")],
                  ...(isConnected ? [["held", `${t("Held", "持有")} (${heldTokensList.length})`]] : []),
                  ["stock", "xStocks"],
                  ["crypto", "Crypto"],
                  ["launchpad", "MERIDIAN"],
                ].map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setPickerTab(k as any)}
                    className={`px-3 py-1 rounded-full text-xs font-semibold transition ${
                      pickerTab === k
                        ? "bg-[#0B0D12] text-white"
                        : "bg-[#F8F9FA] text-[#525866] hover:text-[#0B0D12]"
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-y-auto p-2 divide-y divide-[#F3F4F6]">
              {filteredPickerTokens.map((tok) => {
                const isSelected =
                  (pickerSide === "in" ? inAddr : outAddr).toLowerCase() === tok.address.toLowerCase();
                return (
                  <button
                    key={tok.address}
                    type="button"
                    onClick={() => {
                      if (pickerSide === "in") {
                        if (tok.address.toLowerCase() === outAddr.toLowerCase()) {
                          setOutAddr(inAddr);
                        }
                        setInAddr(tok.address);
                      } else {
                        if (tok.address.toLowerCase() === inAddr.toLowerCase()) {
                          setInAddr(outAddr);
                        }
                        setOutAddr(tok.address);
                      }
                      setPickerSide(null);
                      setTxError(null);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-left transition ${
                      isSelected ? "bg-emerald-50/70" : "hover:bg-[#F8F9FA]"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {renderTokenBadge(tok, "sm")}
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#0B0D12] truncate">
                          {tok.displaySymbol}
                        </div>
                        <div className="text-[11px] text-[#6B7280] truncate">{tok.name}</div>
                      </div>
                    </div>
                    <div className="text-right shrink-0 ml-2">
                      {(heldBalances[tok.address.toLowerCase()] ?? 0n) > 0n ? (
                        <>
                          <div className="text-xs font-mono font-semibold text-emerald-700">
                            {formatTrunc(heldBalances[tok.address.toLowerCase()]!, tok.decimals, 5)}
                          </div>
                          <div className="text-[10px] font-mono text-[#6B7280]">
                            {tok.priceUsd > 0
                              ? formatUsd(
                                  Number(formatUnits(heldBalances[tok.address.toLowerCase()]!, tok.decimals)) *
                                    tok.priceUsd
                                )
                              : t("Held", "持有")}
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="text-xs font-mono text-[#0B0D12]">
                            {tok.priceUsd > 0
                              ? tok.priceUsd < 0.01
                                ? `$${tok.priceUsd.toExponential(2)}`
                                : formatUsd(tok.priceUsd)
                              : "—"}
                          </div>
                          <div className="text-[10px] uppercase tracking-wider text-[#8A909E]">
                            {tok.category === "stock" ? "xStock" : tok.category}
                          </div>
                        </>
                      )}
                    </div>
                  </button>
                );
              })}
              {filteredPickerTokens.length === 0 && (
                <div className="py-10 text-center text-xs text-[#6B7280]">No tokens found.</div>
              )}
            </div>
          </div>
        </div>
      )}
      </>
      )}
    </main>
  );
}
