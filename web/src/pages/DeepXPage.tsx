import { useState, useEffect, useMemo } from "react";
import { Link } from "react-router-dom";
import {
  parseUnits,
  formatUnits,
  decodeEventLog,
  type Address,
} from "viem";
import {
  ArrowLeft,
  Loader2,
  ExternalLink,
  ShieldCheck,
  Search,
  RefreshCw,
  Copy,
  Check,
  Wallet,
  TrendingUp,
  Activity,
  Users,
  Sliders,
  Plus,
  X,
} from "lucide-react";
import { useLaunchpadData, useDeployment, type VaultItem } from "../hooks/useLaunchpadData";
import { useWallet } from "../context/WalletContext";
import {
  ANCHOR_TOKEN_ABI,
  DEEPX_VAULT_ABI,
  DEEPX_VAULT_FACTORY_ABI,
} from "../config/abis";
import { getAnchorDecimals, getPairTicker } from "../config/stocks";
import { getExplorerUrl } from "../config/chains";
import { StockBadge, TokenAvatar, formatUsd, shortAddr } from "../components/Brand";
import { InkAddress } from "../components/InkAddress";

interface VaultActivityItem {
  type: "Minted" | "Redeemed" | "Rebalanced";
  user?: string;
  anchorAmount?: number;
  sharesAmount?: number;
  nav?: number;
  oldPrice?: number;
  newPrice?: number;
  txHash: string;
  blockNumber: number;
}

interface VaultHolder {
  address: string;
  balance: number;
  pct: number;
}

export function DeepXPage() {
  const { vaults, tokens, anchors, loading, refresh } = useLaunchpadData();
  const { deployment } = useDeployment();
  const {
    address,
    isConnected,
    walletClient,
    publicClient,
    selectedChainId,
    chainId,
    switchChain,
    setShowConnectModal,
  } = useWallet();

  const [selectedVault, setSelectedVault] = useState<VaultItem | null>(null);
  const [mode, setMode] = useState<"mint" | "redeem">("mint");
  const [amount, setAmount] = useState("1");
  const [searchQuery, setSearchQuery] = useState("");
  const [leverageFilter, setLeverageFilter] = useState<number>(0); // 0 = All

  const [anchorBal, setAnchorBal] = useState<number>(0);
  const [shareBal, setShareBal] = useState<number>(0);
  const [userVaultBalances, setUserVaultBalances] = useState<Record<string, number>>({});
  const [quoteOut, setQuoteOut] = useState<number>(0);
  const [quoteFee, setQuoteFee] = useState<number>(0);
  const [refPriceUsd, setRefPriceUsd] = useState<number>(0);
  const [vaultOwner, setVaultOwner] = useState<string | null>(null);
  const [factoryOwner, setFactoryOwner] = useState<string | null>(null);

  const [txBusy, setTxBusy] = useState(false);
  const [txMsg, setTxMsg] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<string | null>(null);
  const [txError, setTxError] = useState<string | null>(null);
  const [copiedAddr, setCopiedAddr] = useState<string | null>(null);

  // Simulator state
  const [simMovePct, setSimMovePct] = useState<number>(15);

  // Activity & Holders tabs
  const [infoTab, setInfoTab] = useState<"activity" | "holders">("activity");
  const [activities, setActivities] = useState<VaultActivityItem[]>([]);
  const [holders, setHolders] = useState<VaultHolder[]>([]);
  const [loadingInfo, setLoadingInfo] = useState(false);

  // Owner Create Vault modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newAnchorSym, setNewAnchorSym] = useState("NVDA");
  const [newLeverage, setNewLeverage] = useState<number>(3);
  const [newCap, setNewCap] = useState("500");
  const [newSymbol, setNewSymbol] = useState("");
  const [newName, setNewName] = useState("");

  const filteredVaults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return vaults.filter((v) => {
      if (leverageFilter !== 0 && v.leverage !== leverageFilter) return false;
      if (!q) return true;
      return (
        v.symbol.toLowerCase().includes(q) ||
        v.name.toLowerCase().includes(q) ||
        v.underlyingSymbol.toLowerCase().includes(q) ||
        v.address.toLowerCase().includes(q)
      );
    });
  }, [vaults, searchQuery, leverageFilter]);

  const activeVault = selectedVault ?? filteredVaults[0] ?? vaults[0] ?? null;
  const activeAnchorDecimals = activeVault ? getAnchorDecimals(activeVault.anchorSymbol) : 18;
  const activeAnchorTicker = activeVault ? getPairTicker(activeVault.anchorSymbol) : "";

  const liveUnderlyingPrice = useMemo(() => {
    if (!activeVault) return 0;
    const match = anchors.find((a) => a.symbol === activeVault.anchorSymbol);
    return match?.priceUsd || refPriceUsd || 0;
  }, [activeVault, anchors, refPriceUsd]);

  // Load factory owner & user's balances across all vaults
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        if (deployment?.deepXVaultFactory) {
          const fOwner = await publicClient
            .readContract({
              address: deployment.deepXVaultFactory as Address,
              abi: DEEPX_VAULT_FACTORY_ABI,
              functionName: "owner",
            })
            .catch(() => null);
          if (!cancelled && fOwner) setFactoryOwner(fOwner as string);
        }
        if (address && vaults.length > 0) {
          const bals = await Promise.all(
            vaults.map((v) =>
              publicClient
                .readContract({
                  address: v.address,
                  abi: DEEPX_VAULT_ABI,
                  functionName: "balanceOf",
                  args: [address],
                })
                .then((b) => [v.address, Number(formatUnits(b as bigint, 18))] as const)
                .catch(() => [v.address, 0] as const)
            )
          );
          if (!cancelled) {
            const map: Record<string, number> = {};
            for (const [k, val] of bals) map[k] = val;
            setUserVaultBalances(map);
          }
        }
      } catch {}
    })();
    return () => {
      cancelled = true;
    };
  }, [address, vaults, deployment, publicClient]);

  // Load active vault details, balances & quote
  useEffect(() => {
    if (!activeVault || !activeVault.isLive) return;
    let cancelled = false;
    (async () => {
      try {
        const [refP, vOwner] = await Promise.all([
          publicClient
            .readContract({
              address: activeVault.address,
              abi: DEEPX_VAULT_ABI,
              functionName: "lastReferencePriceUsd8",
            })
            .catch(() => 0n),
          publicClient
            .readContract({
              address: activeVault.address,
              abi: DEEPX_VAULT_ABI,
              functionName: "owner",
            })
            .catch(() => null),
        ]);
        if (!cancelled) {
          setRefPriceUsd(Number(refP as bigint) / 1e8);
          setVaultOwner((vOwner as string) || null);
        }

        if (address) {
          const [aBal, sBal] = await Promise.all([
            publicClient.readContract({
              address: activeVault.anchorToken,
              abi: ANCHOR_TOKEN_ABI,
              functionName: "balanceOf",
              args: [address],
            }),
            publicClient.readContract({
              address: activeVault.address,
              abi: DEEPX_VAULT_ABI,
              functionName: "balanceOf",
              args: [address],
            }),
          ]);
          if (!cancelled) {
            setAnchorBal(Number(formatUnits(aBal as bigint, activeAnchorDecimals)));
            setShareBal(Number(formatUnits(sBal as bigint, 18)));
          }
        }

        const num = Number(amount);
        if (num > 0 && Number.isFinite(num)) {
          const inDecimals = mode === "mint" ? activeAnchorDecimals : 18;
          const outDecimals = mode === "mint" ? 18 : activeAnchorDecimals;
          const wei = parseUnits(amount, inDecimals);
          const [out, fee] = (await publicClient.readContract({
            address: activeVault.address,
            abi: DEEPX_VAULT_ABI,
            functionName: mode === "mint" ? "quoteMint" : "quoteRedeem",
            args: [wei],
          })) as [bigint, bigint];
          if (!cancelled) {
            setQuoteOut(Number(formatUnits(out, outDecimals)));
            setQuoteFee(Number(formatUnits(fee, activeAnchorDecimals)));
          }
        } else if (!cancelled) {
          setQuoteOut(0);
          setQuoteFee(0);
        }
      } catch {}
    })();
    return () => {
      cancelled = true;
    };
  }, [activeVault, address, amount, mode, publicClient, activeAnchorDecimals]);

  // Load Vault Activity (Explorer v2 logs + live RPC) & Holders
  useEffect(() => {
    if (!activeVault || !activeVault.isLive) return;
    let cancelled = false;
    setLoadingInfo(true);
    (async () => {
      try {
        const [logsRes, holdersRes] = await Promise.all([
          fetch(`https://explorer.inkonchain.com/api/v2/addresses/${activeVault.address}/logs`)
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null),
          activeVault.tvlAnchor > 0
            ? fetch(`https://explorer.inkonchain.com/api/v2/tokens/${activeVault.address}/holders`)
                .then((r) => (r.ok ? r.json() : null))
                .catch(() => null)
            : Promise.resolve(null),
        ]);

        const parsedActivities: VaultActivityItem[] = [];
        const rawItems = Array.isArray(logsRes?.items) ? logsRes.items : [];
        for (const item of rawItems) {
          try {
            const topics = (item.topics || []).filter(Boolean);
            if (topics.length === 0) continue;
            const decoded = decodeEventLog({
              abi: DEEPX_VAULT_ABI,
              data: item.data || "0x",
              topics,
            });
            if (decoded.eventName === "Minted") {
              const args = decoded.args as any;
              parsedActivities.push({
                type: "Minted",
                user: args.user,
                anchorAmount: Number(formatUnits(args.anchorIn, activeAnchorDecimals)),
                sharesAmount: Number(formatUnits(args.sharesOut, 18)),
                nav: Number(formatUnits(args.navPerShareE18, 18)),
                txHash: item.tx_hash || item.transaction_hash || "",
                blockNumber: Number(item.block_number || 0),
              });
            } else if (decoded.eventName === "Redeemed") {
              const args = decoded.args as any;
              parsedActivities.push({
                type: "Redeemed",
                user: args.user,
                sharesAmount: Number(formatUnits(args.sharesIn, 18)),
                anchorAmount: Number(formatUnits(args.anchorOut, activeAnchorDecimals)),
                nav: Number(formatUnits(args.navPerShareE18, 18)),
                txHash: item.tx_hash || item.transaction_hash || "",
                blockNumber: Number(item.block_number || 0),
              });
            } else if (decoded.eventName === "Rebalanced") {
              const args = decoded.args as any;
              parsedActivities.push({
                type: "Rebalanced",
                oldPrice: Number(args.oldPriceUsd8) / 1e8,
                newPrice: Number(args.newPriceUsd8) / 1e8,
                nav: Number(formatUnits(args.newNavE18, 18)),
                txHash: item.tx_hash || item.transaction_hash || "",
                blockNumber: Number(item.block_number || 0),
              });
            }
          } catch {}
        }

        const parsedHolders: VaultHolder[] = [];
        const hItems = Array.isArray(holdersRes?.items) ? holdersRes.items : [];
        let totalBal = 0;
        const temp = hItems.map((h: any) => {
          const bal = Number(h.value || "0") / 1e18;
          totalBal += bal;
          return { address: h.address?.hash || "", balance: bal };
        });
        for (const h of temp) {
          if (h.address && h.balance > 0) {
            parsedHolders.push({
              address: h.address,
              balance: h.balance,
              pct: totalBal > 0 ? (h.balance / totalBal) * 100 : 0,
            });
          }
        }

        if (!cancelled) {
          setActivities(parsedActivities.slice(0, 25));
          setHolders(parsedHolders.slice(0, 25));
        }
      } catch {}
      if (!cancelled) setLoadingInfo(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [activeVault, activeAnchorDecimals]);

  const setAmountPct = (pct: number) => {
    const bal = mode === "mint" ? anchorBal : shareBal;
    if (bal <= 0) return;
    const floored = Math.floor(bal * pct * 1e6) / 1e6;
    const val = floored.toFixed(6).replace(/\.?0+$/, "");
    setAmount(val || "0");
  };

  const copyAddr = (addr: string) => {
    navigator.clipboard.writeText(addr);
    setCopiedAddr(addr);
    setTimeout(() => setCopiedAddr(null), 1400);
  };

  const addVaultToWallet = async (v: VaultItem) => {
    try {
      const eth = (window as any).ethereum;
      if (!eth) return;
      await eth.request({
        method: "wallet_watchAsset",
        params: {
          type: "ERC20",
          options: {
            address: v.address,
            symbol: v.symbol.slice(0, 11),
            decimals: 18,
          },
        },
      });
    } catch {}
  };

  const handleAction = async () => {
    if (!activeVault) return;
    setTxError(null);
    setTxMsg(null);
    setTxHash(null);
    if (!isConnected || !walletClient || !address) {
      setShowConnectModal(true);
      return;
    }
    if (!activeVault.isLive) {
      setTxError("Vault is not deployed on this network.");
      return;
    }
    const num = Number(amount);
    if (!num || num <= 0) return;

    setTxBusy(true);
    try {
      if (chainId !== selectedChainId) await switchChain(selectedChainId);

      if (mode === "mint") {
        const wei = parseUnits(amount, activeAnchorDecimals);
        const allow = (await publicClient.readContract({
          address: activeVault.anchorToken,
          abi: ANCHOR_TOKEN_ABI,
          functionName: "allowance",
          args: [address, activeVault.address],
        })) as bigint;
        if (allow < wei) {
          setTxMsg(`Approving ${amount} ${activeAnchorTicker}...`);
          const appHash = await walletClient.writeContract({
            address: activeVault.anchorToken,
            abi: ANCHOR_TOKEN_ABI,
            functionName: "approve",
            args: [activeVault.address, wei],
            chain: walletClient.chain,
            account: walletClient.account!,
          });
          const appRec = await publicClient.waitForTransactionReceipt({ hash: appHash });
          if (appRec.status === "reverted") throw new Error("Approval reverted on-chain.");
        }
        setTxMsg(`Minting $${activeVault.symbol}...`);
        const hash = await walletClient.writeContract({
          address: activeVault.address,
          abi: DEEPX_VAULT_ABI,
          functionName: "mint",
          args: [wei],
          chain: walletClient.chain,
          account: walletClient.account!,
        });
        const rec = await publicClient.waitForTransactionReceipt({ hash });
        if (rec.status === "reverted") throw new Error("Mint transaction reverted on-chain.");
        setTxHash(hash);
        setTxMsg(`Minted $${activeVault.symbol} shares successfully.`);
      } else {
        const wei = parseUnits(amount, 18);
        setTxMsg(`Redeeming $${activeVault.symbol}...`);
        const hash = await walletClient.writeContract({
          address: activeVault.address,
          abi: DEEPX_VAULT_ABI,
          functionName: "redeem",
          args: [wei],
          chain: walletClient.chain,
          account: walletClient.account!,
        });
        const rec = await publicClient.waitForTransactionReceipt({ hash });
        if (rec.status === "reverted") throw new Error("Redeem transaction reverted on-chain.");
        setTxHash(hash);
        setTxMsg(`Redeemed ${activeAnchorTicker} successfully.`);
      }
      await refresh();
    } catch (e: any) {
      setTxError(e?.shortMessage || e?.message || "Transaction failed");
    } finally {
      setTxBusy(false);
    }
  };

  const handleRebalance = async () => {
    if (!activeVault || !walletClient || !address || liveUnderlyingPrice <= 0) return;
    setTxError(null);
    setTxMsg(null);
    setTxHash(null);
    setTxBusy(true);
    try {
      if (chainId !== selectedChainId) await switchChain(selectedChainId);
      const priceUsd8 = BigInt(Math.max(1, Math.round(liveUnderlyingPrice * 1e8)));
      setTxMsg(`Rebalancing $${activeVault.symbol} to ${formatUsd(liveUnderlyingPrice)}...`);
      const hash = await walletClient.writeContract({
        address: activeVault.address,
        abi: DEEPX_VAULT_ABI,
        functionName: "rebalance",
        args: [priceUsd8],
        chain: walletClient.chain,
        account: walletClient.account!,
      });
      const rec = await publicClient.waitForTransactionReceipt({ hash });
      if (rec.status === "reverted") throw new Error("Rebalance reverted on-chain.");
      setTxHash(hash);
      setTxMsg(`Rebalanced $${activeVault.symbol} NAV to live price.`);
      await refresh();
    } catch (e: any) {
      setTxError(e?.shortMessage || e?.message || "Rebalance failed");
    } finally {
      setTxBusy(false);
    }
  };

  const handleCreateVault = async () => {
    if (!deployment?.deepXVaultFactory || !walletClient || !address) return;
    const anchorObj = anchors.find((a) => a.symbol === newAnchorSym);
    if (!anchorObj) return;
    setTxError(null);
    setTxMsg(null);
    setTxBusy(true);
    try {
      if (chainId !== selectedChainId) await switchChain(selectedChainId);
      const sym = (newSymbol.trim() || `${newAnchorSym}${newLeverage}X`).toUpperCase();
      const name = newName.trim() || `MeridianX ${newLeverage}x ${anchorObj.name}`;
      const dec = getAnchorDecimals(anchorObj.symbol);
      const capWei = parseUnits(newCap || "500", dec);
      const initNav = parseUnits("1", 18);
      const refUsd8 = BigInt(Math.max(1, Math.round((anchorObj.priceUsd || 100) * 1e8)));

      setTxMsg(`Deploying ${sym} (${newLeverage}×) on Ink Mainnet...`);
      const hash = await walletClient.writeContract({
        address: deployment.deepXVaultFactory as Address,
        abi: DEEPX_VAULT_FACTORY_ABI,
        functionName: "createVault",
        args: [name, sym, anchorObj.address, anchorObj.symbol, newLeverage, capWei, initNav, refUsd8],
        chain: walletClient.chain,
        account: walletClient.account!,
      });
      const rec = await publicClient.waitForTransactionReceipt({ hash });
      if (rec.status === "reverted") throw new Error("Create vault reverted on-chain.");
      setTxHash(hash);
      setTxMsg(`Deployed vault $${sym} on Ink Mainnet!`);
      setCreateOpen(false);
      await refresh();
    } catch (e: any) {
      setTxError(e?.shortMessage || e?.message || "Create vault failed");
    } finally {
      setTxBusy(false);
    }
  };

  const totalTvlUsd = vaults.reduce((s, v) => s + v.tvlUsd, 0);
  const userTotalPortfolioUsd = vaults.reduce(
    (s, v) => s + (userVaultBalances[v.address] || 0) * v.navUsd,
    0
  );
  const isVaultOwner = Boolean(
    address && vaultOwner && address.toLowerCase() === vaultOwner.toLowerCase()
  );
  const isFactoryOwner = Boolean(
    address && factoryOwner && address.toLowerCase() === factoryOwner.toLowerCase()
  );

  // Simulator math
  const simLeveredMovePct = activeVault
    ? Math.max(-99, simMovePct * activeVault.leverage)
    : 0;
  const simProjectedNav = activeVault
    ? Math.max(0.0001, activeVault.navUsd * (1 + simLeveredMovePct / 100))
    : 0;
  const simDepositUsd = Math.max(0, Number(amount) || 1) * (liveUnderlyingPrice || 100);
  const simSpotValue = simDepositUsd * (1 + simMovePct / 100);
  const simVaultValue = simDepositUsd * (1 + simLeveredMovePct / 100);

  return (
    <main className="w-full max-w-6xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
      {/* Crisp Swiss Header Banner */}
      <header className="swiss-card rounded-3xl p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6 bg-gradient-to-br from-white via-white to-violet-50/70">
        <div className="max-w-xl space-y-2">
          <Link
            to="/tokens"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#525866] hover:text-[#0B0D12] transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to markets
          </Link>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-violet-700">
            MeridianX Structured Leverage · Ink Mainnet
          </div>
          <h1 className="font-serif text-4xl sm:text-5xl text-[#0B0D12]">MeridianX Vaults</h1>
          <p className="text-xs sm:text-sm text-[#525866] leading-relaxed">
            Hold leveraged equity exposure like any standard ERC-20 token. No margin accounts, no
            liquidations — mint and redeem directly against official Ink xStocks.
          </p>
        </div>

        <div className="flex flex-col items-start md:items-end gap-3 shrink-0">
          <div
            aria-hidden
            className="select-none font-serif italic text-5xl sm:text-6xl tracking-tight text-violet-700/85 leading-none"
          >
            2× 3× 5×
          </div>
          {isFactoryOwner && (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="swiss-btn-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold"
            >
              <Plus className="w-3.5 h-3.5" />
              Deploy new vault
            </button>
          )}
        </div>
      </header>

      {/* Protocol & User Vault Summary Metrics */}
      <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        <div className="swiss-card rounded-2xl p-4">
          <dt className="text-[11px] text-[#6B7280] font-medium">Total Vault TVL</dt>
          <dd className="mt-1 text-xl font-bold font-mono text-[#0B0D12]">
            {formatUsd(totalTvlUsd)}
          </dd>
        </div>
        <div className="swiss-card rounded-2xl p-4">
          <dt className="text-[11px] text-[#6B7280] font-medium">Active Vaults</dt>
          <dd className="mt-1 text-xl font-bold font-mono text-[#0B0D12]">{vaults.length}</dd>
        </div>
        <div className="swiss-card rounded-2xl p-4">
          <dt className="text-[11px] text-[#6B7280] font-medium">Your Vault Portfolio</dt>
          <dd className="mt-1 text-xl font-bold font-mono text-emerald-700">
            {formatUsd(userTotalPortfolioUsd)}
          </dd>
        </div>
        <div className="swiss-card rounded-2xl p-4">
          <dt className="text-[11px] text-[#6B7280] font-medium">Mint / Redeem Fee</dt>
          <dd className="mt-1 text-xl font-bold font-mono text-violet-700">0.30%</dd>
        </div>
      </dl>

      {/* Search + Leverage Filter Bar */}
      <section className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#8A909E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search vault symbol, stock or address"
            className="w-full h-10 pl-10 pr-4 rounded-xl bg-white border border-[#E2E4EA] text-sm text-[#0B0D12] placeholder:text-[#8A909E] focus:outline-none focus:border-[#0B0D12] transition"
          />
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex items-center p-0.5 rounded-full bg-white border border-[#E2E4EA]">
            {[
              [0, "All"],
              [2, "2×"],
              [3, "3×"],
              [5, "5×"],
            ].map(([lev, label]) => (
              <button
                key={lev}
                type="button"
                onClick={() => setLeverageFilter(lev as number)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition ${
                  leverageFilter === lev
                    ? "bg-[#0B0D12] text-white"
                    : "text-[#525866] hover:text-[#0B0D12]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => refresh()}
            title="Refresh live vault data"
            className="w-9 h-9 rounded-full bg-white border border-[#E2E4EA] text-[#525866] hover:text-[#0B0D12] inline-flex items-center justify-center transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </section>

      {/* Vaults Grid */}
      <section aria-label="Vaults" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredVaults.map((v) => {
          const isActive = activeVault?.address === v.address;
          const myBal = userVaultBalances[v.address] || 0;
          return (
            <button
              key={v.address}
              type="button"
              onClick={() => setSelectedVault(v)}
              className={`swiss-card swiss-card-hover rounded-3xl p-5 text-left transition ${
                isActive ? "ring-2 ring-violet-600 border-violet-300" : ""
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="inline-flex items-center gap-2">
                  <StockBadge symbol={v.underlyingSymbol} size="md" />
                  <span className="px-2.5 py-0.5 rounded-full bg-violet-50 border border-violet-200 text-[11px] font-bold text-violet-700">
                    {v.leverage}×
                  </span>
                </div>
                {myBal > 0 ? (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[10px] font-mono font-semibold text-emerald-700">
                    Held {myBal.toFixed(2)}
                  </span>
                ) : (
                  <span className="text-[11px] font-mono text-[#8A909E]">{shortAddr(v.address)}</span>
                )}
              </div>

              <div className="mt-4">
                <div className="text-xs font-semibold text-[#6B7280]">${v.symbol}</div>
                <div className="text-2xl font-bold font-mono text-[#0B0D12] tracking-tight">
                  {formatUsd(v.navUsd)}
                </div>
                <div className="text-xs text-[#6B7280] mt-0.5">{v.name}</div>
              </div>

              <div className="mt-4">
                <div className="flex items-center justify-between text-[11px] text-[#6B7280] mb-1.5">
                  <span>TVL {formatUsd(v.tvlUsd)}</span>
                  <span>
                    {v.capPct}% of {formatUsd(v.capUsd)} cap
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[#ECEEF2] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-violet-600"
                    style={{ width: `${Math.max(2, v.capPct)}%` }}
                  />
                </div>
              </div>
            </button>
          );
        })}
      </section>

      {/* Active Vault Mint / Redeem Console */}
      {activeVault && (
        <section className="swiss-card rounded-3xl p-6 sm:p-7 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <StockBadge symbol={activeVault.underlyingSymbol} size="lg" />
                <div>
                  <h2 className="text-xl font-bold text-[#0B0D12]">
                    ${activeVault.symbol} · {activeVault.leverage}×
                  </h2>
                  <div className="text-xs text-[#6B7280]">{activeVault.name}</div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-2xl bg-[#F8F9FA] p-3.5">
                <div className="text-[11px] text-[#6B7280]">Share NAV</div>
                <div className="text-lg font-bold font-mono text-[#0B0D12] mt-0.5">
                  {formatUsd(activeVault.navUsd)}
                </div>
              </div>
              <div className="rounded-2xl bg-[#F8F9FA] p-3.5">
                <div className="text-[11px] text-[#6B7280]">Your Position</div>
                <div className="text-lg font-bold font-mono text-[#0B0D12] mt-0.5">
                  {shareBal.toFixed(3)}{" "}
                  <span className="text-[11px] text-[#6B7280]">{activeVault.symbol}</span>
                </div>
                {shareBal > 0 && (
                  <div className="text-[11px] font-mono text-emerald-700">
                    ≈ {formatUsd(shareBal * activeVault.navUsd)}
                  </div>
                )}
              </div>
              <div className="rounded-2xl bg-[#F8F9FA] p-3.5">
                <div className="text-[11px] text-[#6B7280]">Live {activeAnchorTicker}</div>
                <div className="text-sm font-bold font-mono text-[#0B0D12] mt-0.5">
                  {liveUnderlyingPrice > 0 ? formatUsd(liveUnderlyingPrice) : "—"}
                </div>
              </div>
              <div className="rounded-2xl bg-[#F8F9FA] p-3.5">
                <div className="text-[11px] text-[#6B7280]">Last Rebalance Ref</div>
                <div className="text-sm font-bold font-mono text-[#525866] mt-0.5">
                  {refPriceUsd > 0 ? formatUsd(refPriceUsd) : "—"}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#F0F1F4]">
              <button
                type="button"
                onClick={() => addVaultToWallet(activeVault)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[11px] font-semibold text-[#0B0D12] transition"
              >
                <Wallet className="w-3 h-3" />
                Add to wallet
              </button>
              <button
                type="button"
                onClick={() => copyAddr(activeVault.address)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[11px] font-semibold text-[#0B0D12] transition"
              >
                {copiedAddr === activeVault.address ? (
                  <Check className="w-3 h-3 text-emerald-600" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
                {copiedAddr === activeVault.address ? "Copied" : shortAddr(activeVault.address)}
              </button>
              <a
                href={getExplorerUrl(selectedChainId, "address", activeVault.address)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[11px] font-semibold text-[#0B0D12] transition"
              >
                Explorer <ExternalLink className="w-3 h-3" />
              </a>
            </div>

            {isVaultOwner && liveUnderlyingPrice > 0 && (
              <div className="rounded-2xl bg-violet-50 border border-violet-200 p-3.5 flex items-center justify-between gap-3">
                <div className="text-xs text-violet-900">
                  <div className="font-semibold">Vault Owner · Sync NAV</div>
                  <div className="text-[11px] text-violet-700">
                    Rebalance to live {formatUsd(liveUnderlyingPrice)}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={txBusy}
                  onClick={handleRebalance}
                  className="px-3.5 py-1.5 rounded-full bg-violet-700 hover:bg-violet-800 text-white text-xs font-semibold disabled:opacity-50 transition shrink-0"
                >
                  Rebalance
                </button>
              </div>
            )}

            <div className="flex items-center gap-1.5 text-xs text-[#6B7280]">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              Zero liquidations · 0.30% mint/redeem fee
            </div>
          </div>

          <div className="lg:col-span-7 space-y-4">
            <div className="flex items-center justify-between">
              <div className="inline-flex p-1 rounded-full bg-[#F3F4F6]">
                <button
                  type="button"
                  onClick={() => setMode("mint")}
                  className={`px-4 py-1.5 rounded-full text-xs font-semibold transition ${
                    mode === "mint"
                      ? "bg-[#0B0D12] text-white"
                      : "text-[#525866] hover:text-[#0B0D12]"
                  }`}
                >
                  Mint {activeVault.symbol}
                </button>
                <button
                  type="button"
                  onClick={() => setMode("redeem")}
                  className={`px-4 py-1.5 rounded-full text-xs font-semibold transition ${
                    mode === "redeem"
                      ? "bg-[#0B0D12] text-white"
                      : "text-[#525866] hover:text-[#0B0D12]"
                  }`}
                >
                  Redeem {activeAnchorTicker}
                </button>
              </div>

              <div className="flex items-center gap-2.5">
                <Link
                  to="/swap"
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100 transition"
                >
                  Get {activeAnchorTicker}
                </Link>
                <a
                  href={`https://explorer.inkonchain.com/token/${activeVault.anchorToken}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B0D12] hover:underline"
                >
                  {activeAnchorTicker} <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>

            <div className="rounded-2xl bg-[#F8F9FA] border border-[#E6E7EC] p-4 space-y-2.5">
              <div className="flex items-center justify-between text-[11px] text-[#6B7280]">
                <span>
                  {mode === "mint" ? `Deposit ${activeAnchorTicker}` : `Burn ${activeVault.symbol}`}
                </span>
                <span className="font-mono">
                  Balance: {(mode === "mint" ? anchorBal : shareBal).toFixed(4)}{" "}
                  {mode === "mint" ? activeAnchorTicker : activeVault.symbol}
                </span>
              </div>
              <input
                type="number"
                min="0"
                step="any"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.0"
                className="w-full bg-transparent text-2xl font-bold font-mono text-[#0B0D12] focus:outline-none"
              />
              <div className="flex items-center gap-1.5">
                {[
                  ["25%", 0.25],
                  ["50%", 0.5],
                  ["75%", 0.75],
                  ["MAX", 1],
                ].map(([lbl, pct]) => (
                  <button
                    key={lbl as string}
                    type="button"
                    onClick={() => setAmountPct(pct as number)}
                    className="px-2.5 py-0.5 rounded-md bg-white border border-[#E2E4EA] hover:border-[#0B0D12] text-[10px] font-semibold text-[#374151] transition"
                  >
                    {lbl as string}
                  </button>
                ))}
              </div>
              <div className="pt-2.5 border-t border-[#E6E7EC] space-y-1.5 text-xs">
                <div className="flex items-center justify-between text-[#6B7280]">
                  <span>Estimated output</span>
                  <span className="font-mono font-semibold text-[#0B0D12]">
                    {quoteOut.toFixed(4)}{" "}
                    {mode === "mint" ? activeVault.symbol : activeAnchorTicker}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px] text-[#8A909E]">
                  <span>Protocol fee (0.30%)</span>
                  <span className="font-mono">
                    {quoteFee.toFixed(5)} {activeAnchorTicker}
                  </span>
                </div>
              </div>
            </div>

            <button
              type="button"
              disabled={txBusy}
              onClick={handleAction}
              className="w-full swiss-btn-primary py-3 rounded-full text-xs font-semibold disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {txBusy && <Loader2 className="w-4 h-4 animate-spin" />}
              {!isConnected
                ? "Connect Wallet"
                : txBusy
                ? "Confirming on Ink..."
                : mode === "mint"
                ? `Mint $${activeVault.symbol}`
                : `Redeem ${activeAnchorTicker}`}
            </button>

            {txMsg && (
              <div className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                <span>{txMsg}</span>
                {txHash && (
                  <a
                    href={getExplorerUrl(selectedChainId, "tx", txHash)}
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold underline shrink-0"
                  >
                    Tx ↗
                  </a>
                )}
              </div>
            )}
            {txError && (
              <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2 break-words">
                {txError}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Interactive Leverage Payoff Simulator + On-Chain Activity / Holders */}
      {activeVault && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Leverage Simulator */}
          <div className="lg:col-span-5 swiss-card rounded-3xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-violet-700" />
                <h3 className="text-sm font-bold text-[#0B0D12]">
                  {activeVault.leverage}× Leverage Simulator
                </h3>
              </div>
              <span
                className={`text-xs font-mono font-bold px-2.5 py-0.5 rounded-full ${
                  simMovePct >= 0
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-red-50 text-red-700"
                }`}
              >
                {activeAnchorTicker} {simMovePct >= 0 ? "+" : ""}
                {simMovePct}%
              </span>
            </div>

            <div>
              <input
                type="range"
                min={-25}
                max={60}
                step={1}
                value={simMovePct}
                onChange={(e) => setSimMovePct(Number(e.target.value))}
                className="w-full accent-violet-700 cursor-pointer"
              />
              <div className="flex justify-between text-[10px] font-mono text-[#8A909E] mt-1">
                <span>-25%</span>
                <span>0%</span>
                <span>+30%</span>
                <span>+60%</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <div className="rounded-2xl bg-[#F8F9FA] p-3.5">
                <div className="text-[11px] text-[#6B7280]">Spot {activeAnchorTicker} (1×)</div>
                <div className="text-base font-bold font-mono text-[#0B0D12] mt-0.5">
                  {formatUsd(simSpotValue)}
                </div>
                <div
                  className={`text-[11px] font-mono font-semibold ${
                    simMovePct >= 0 ? "text-emerald-700" : "text-red-600"
                  }`}
                >
                  {simMovePct >= 0 ? "+" : ""}
                  {simMovePct.toFixed(1)}%
                </div>
              </div>

              <div className="rounded-2xl bg-violet-50/70 border border-violet-200/70 p-3.5">
                <div className="text-[11px] text-violet-700 font-medium">
                  ${activeVault.symbol} ({activeVault.leverage}×)
                </div>
                <div className="text-base font-bold font-mono text-[#0B0D12] mt-0.5">
                  {formatUsd(simVaultValue)}
                </div>
                <div
                  className={`text-[11px] font-mono font-semibold ${
                    simLeveredMovePct >= 0 ? "text-emerald-700" : "text-red-600"
                  }`}
                >
                  {simLeveredMovePct >= 0 ? "+" : ""}
                  {simLeveredMovePct.toFixed(1)}% · NAV {formatUsd(simProjectedNav)}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 text-[11px] text-[#6B7280]">
              <TrendingUp className="w-3.5 h-3.5 text-violet-600 shrink-0" />
              Simulated on {Math.max(0, Number(amount) || 1)} {activeAnchorTicker} deposit (
              {formatUsd(simDepositUsd)}). Floor NAV protects against zero-liquidation.
            </div>
          </div>

          {/* Live Vault Activity & Holders */}
          <div className="lg:col-span-7 swiss-card rounded-3xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#ECEEF2] pb-3">
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={() => setInfoTab("activity")}
                  className={`inline-flex items-center gap-1.5 text-xs font-semibold pb-1 border-b-2 transition ${
                    infoTab === "activity"
                      ? "text-[#0B0D12] border-[#0B0D12]"
                      : "text-[#6B7280] border-transparent hover:text-[#0B0D12]"
                  }`}
                >
                  <Activity className="w-3.5 h-3.5" />
                  Vault Activity ({activities.length})
                </button>
                <button
                  type="button"
                  onClick={() => setInfoTab("holders")}
                  className={`inline-flex items-center gap-1.5 text-xs font-semibold pb-1 border-b-2 transition ${
                    infoTab === "holders"
                      ? "text-[#0B0D12] border-[#0B0D12]"
                      : "text-[#6B7280] border-transparent hover:text-[#0B0D12]"
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  Holders ({holders.length})
                </button>
              </div>
              <span className="text-[11px] font-mono text-[#8A909E]">${activeVault.symbol}</span>
            </div>

            {loadingInfo ? (
              <div className="py-10 text-center text-xs text-[#8A909E]">
                Loading on-chain vault data...
              </div>
            ) : infoTab === "activity" ? (
              activities.length === 0 ? (
                <div className="py-10 text-center text-xs text-[#6B7280]">
                  No mint/redeem events yet for ${activeVault.symbol}. Be the first to mint above.
                </div>
              ) : (
                <div className="max-h-64 overflow-y-auto divide-y divide-[#F1F2F6] text-xs">
                  {activities.map((a, idx) => (
                    <div key={`${a.txHash}-${idx}`} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                            a.type === "Minted"
                              ? "bg-emerald-50 text-emerald-700"
                              : a.type === "Redeemed"
                              ? "bg-amber-50 text-amber-800"
                              : "bg-violet-50 text-violet-700"
                          }`}
                        >
                          {a.type}
                        </span>
                        <span className="font-mono text-[#374151] truncate">
                          {a.type === "Rebalanced"
                            ? `${formatUsd(a.oldPrice || 0)} → ${formatUsd(a.newPrice || 0)}`
                            : `${(a.anchorAmount || 0).toFixed(4)} ${activeAnchorTicker} ↔ ${(
                                a.sharesAmount || 0
                              ).toFixed(4)} ${activeVault.symbol}`}
                        </span>
                      </div>
                      {a.txHash && (
                        <a
                          href={getExplorerUrl(selectedChainId, "tx", a.txHash)}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[11px] font-mono text-emerald-700 hover:underline shrink-0"
                        >
                          Tx ↗
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              )
            ) : holders.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#6B7280]">
                No share holders yet for ${activeVault.symbol}.
              </div>
            ) : (
              <div className="max-h-64 overflow-y-auto divide-y divide-[#F1F2F6] text-xs">
                {holders.map((h, idx) => (
                  <div key={h.address} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="font-mono text-[#8A909E] w-5">#{idx + 1}</span>
                      <a
                        href={getExplorerUrl(selectedChainId, "address", h.address)}
                        target="_blank"
                        rel="noreferrer"
                        className="font-mono text-[#0B0D12] hover:text-emerald-700 truncate"
                      >
                        <InkAddress address={h.address} />
                      </a>
                    </div>
                    <div className="text-right font-mono shrink-0">
                      <span className="font-semibold text-[#0B0D12]">
                        {h.balance.toFixed(3)} {activeVault.symbol}
                      </span>
                      <span className="text-[#8A909E] ml-2">{h.pct.toFixed(1)}%</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Paired Coins */}
      {tokens.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#6B7280]">
            Paired Coins on Ink
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {tokens.slice(0, 4).map((t) => (
              <Link
                key={t.address}
                to={`/tokens/${t.address}`}
                className="swiss-card swiss-card-hover rounded-2xl p-4 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <TokenAvatar symbol={t.symbol} imageURI={t.imageURI} size="sm" />
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[#0B0D12] truncate">${t.symbol}</div>
                    <div className="text-xs font-mono text-[#6B7280]">{formatUsd(t.fdvUsd)}</div>
                  </div>
                </div>
                <StockBadge symbol={t.anchorSymbol} size="xs" />
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Owner Create New Vault Modal */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B0D12]/40 backdrop-blur-sm p-4"
          onClick={() => setCreateOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-white border border-[#E2E4EA] p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#0B0D12]">Deploy New MeridianX Vault</h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="p-1.5 rounded-full text-[#6B7280] hover:text-[#0B0D12]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-[#525866] font-medium mb-1">Underlying Ink Pair</label>
                <select
                  value={newAnchorSym}
                  onChange={(e) => setNewAnchorSym(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-[#F8F9FA] border border-[#E2E4EA] text-sm text-[#0B0D12]"
                >
                  {anchors.map((a) => (
                    <option key={a.symbol} value={a.symbol}>
                      {getPairTicker(a.symbol)} — {a.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[#525866] font-medium mb-1">Leverage</label>
                <div className="grid grid-cols-4 gap-2">
                  {[1, 2, 3, 5].map((l) => (
                    <button
                      key={l}
                      type="button"
                      onClick={() => setNewLeverage(l)}
                      className={`py-2 rounded-xl font-bold border transition ${
                        newLeverage === l
                          ? "bg-[#0B0D12] text-white border-[#0B0D12]"
                          : "bg-white text-[#525866] border-[#E2E4EA]"
                      }`}
                    >
                      {l}×
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[#525866] font-medium mb-1">Vault Symbol</label>
                  <input
                    type="text"
                    value={newSymbol}
                    onChange={(e) => setNewSymbol(e.target.value)}
                    placeholder={`${newAnchorSym}${newLeverage}X`}
                    className="w-full h-10 px-3 rounded-xl bg-[#F8F9FA] border border-[#E2E4EA] text-sm font-mono text-[#0B0D12]"
                  />
                </div>
                <div>
                  <label className="block text-[#525866] font-medium mb-1">TVL Cap (anchor)</label>
                  <input
                    type="number"
                    value={newCap}
                    onChange={(e) => setNewCap(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-[#F8F9FA] border border-[#E2E4EA] text-sm font-mono text-[#0B0D12]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[#525866] font-medium mb-1">Vault Name (optional)</label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder={`MeridianX ${newLeverage}x ${newAnchorSym}`}
                  className="w-full h-10 px-3 rounded-xl bg-[#F8F9FA] border border-[#E2E4EA] text-sm text-[#0B0D12]"
                />
              </div>
            </div>

            <button
              type="button"
              disabled={txBusy}
              onClick={handleCreateVault}
              className="w-full swiss-btn-primary py-3 rounded-full text-xs font-semibold disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {txBusy && <Loader2 className="w-4 h-4 animate-spin" />}
              Deploy Vault on Ink Mainnet
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
