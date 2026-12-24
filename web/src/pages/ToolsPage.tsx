import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Wrench,
  ArrowLeftRight,
  Flame,
  Send,
  Search,
  Loader2,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  Droplets,
} from "lucide-react";
import { formatEther, formatUnits, isAddress, parseEther, parseUnits, type Address } from "viem";
import { useWallet } from "../context/WalletContext";
import { useLanguage } from "../context/LanguageContext";
import { useLaunchpadData } from "../hooks/useLaunchpadData";
import { WETH_ABI } from "../config/abis";

const ERC20_TOOL_ABI = [
  { type: "function", name: "name", stateMutability: "view", inputs: [], outputs: [{ type: "string" }] },
  { type: "function", name: "symbol", stateMutability: "view", inputs: [], outputs: [{ type: "string" }] },
  { type: "function", name: "decimals", stateMutability: "view", inputs: [], outputs: [{ type: "uint8" }] },
  { type: "function", name: "totalSupply", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ name: "a", type: "address" }], outputs: [{ type: "uint256" }] },
  {
    type: "function",
    name: "transfer",
    stateMutability: "nonpayable",
    inputs: [
      { name: "to", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [{ type: "bool" }],
  },
] as const;
import { shortAddr } from "../components/Brand";
import { getChainById } from "../config/chains";

const WETH_ADDR = "0x4200000000000000000000000000000000000006" as Address;
const USDC_ADDR = "0x2D270e6886d130D724215A266106e6832161EAEd" as Address;
const MRDN_ADDR = "0xe7d95AF2A587407fCEfc732c8755c3A693bf37E6" as Address;
const DEAD_ADDR = "0x000000000000000000000000000000000000dEaD" as Address;
const UNISWAP_V3_FACTORY = "0x640887A9ba3A9C53Ed27D0F7e8246A4F933f3424" as Address;
const ZERO_ADDR = "0x0000000000000000000000000000000000000000" as Address;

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

type ToolTab = "wrap" | "burn" | "multisend" | "inspector";

interface InspectedToken {
  address: Address;
  name: string;
  symbol: string;
  decimals: number;
  totalSupply: number;
  burned: number;
  pools: { pair: string; fee: string; pool: Address }[];
}

function fmtNum(n: number, maxFrac = 6): string {
  if (!Number.isFinite(n) || n === 0) return "0";
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return n.toLocaleString("en-US", { maximumFractionDigits: 2 });
  return n.toFixed(Math.min(4, maxFrac)).replace(/0+$/, "").replace(/\.$/, "");
}

export function ToolsPage() {
  const { tokens } = useLaunchpadData();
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

  const [tab, setTab] = useState<ToolTab>("wrap");

  // 1. Wrap / Unwrap state
  const [wrapDir, setWrapDir] = useState<"wrap" | "unwrap">("wrap");
  const [wrapAmt, setWrapAmt] = useState("");
  const [ethBal, setEthBal] = useState(0);
  const [wethBal, setWethBal] = useState(0);
  const [wrapBusy, setWrapBusy] = useState(false);
  const [wrapMsg, setWrapMsg] = useState<string | null>(null);
  const [wrapTx, setWrapTx] = useState<string | null>(null);
  const [wrapErr, setWrapErr] = useState<string | null>(null);

  // 2. Burn Tool state
  const [burnTokenAddr, setBurnTokenAddr] = useState<string>(MRDN_ADDR);
  const [burnAmt, setBurnAmt] = useState("");
  const [burnMeta, setBurnMeta] = useState<{ symbol: string; decimals: number; bal: number; supply: number } | null>(null);
  const [burnBusy, setBurnBusy] = useState(false);
  const [burnMsg, setBurnMsg] = useState<string | null>(null);
  const [burnTx, setBurnTx] = useState<string | null>(null);
  const [burnErr, setBurnErr] = useState<string | null>(null);

  // 3. Multi-Send state
  const [msAsset, setMsAsset] = useState<string>("ETH");
  const [msCustomAddr, setMsCustomAddr] = useState<string>("");
  const [msLines, setMsLines] = useState<string>("");
  const [msBusy, setMsBusy] = useState(false);
  const [msProgress, setMsProgress] = useState<string | null>(null);
  const [msTxs, setMsTxs] = useState<{ to: string; hash: string }[]>([]);
  const [msErr, setMsErr] = useState<string | null>(null);

  // 4. Token & Pool Inspector state
  const [inspectInput, setInspectInput] = useState<string>(MRDN_ADDR);
  const [inspectLoading, setInspectLoading] = useState(false);
  const [inspectErr, setInspectErr] = useState<string | null>(null);
  const [inspected, setInspected] = useState<InspectedToken | null>(null);

  // Load ETH & WETH balances
  const loadWrapBalances = useCallback(async () => {
    if (!userAddress) {
      setEthBal(0);
      setWethBal(0);
      return;
    }
    try {
      const [e, w] = await Promise.all([
        publicClient.getBalance({ address: userAddress }),
        publicClient.readContract({
          address: WETH_ADDR,
          abi: ERC20_TOOL_ABI,
          functionName: "balanceOf",
          args: [userAddress],
        }) as Promise<bigint>,
      ]);
      setEthBal(Number(formatEther(e)));
      setWethBal(Number(formatEther(w)));
    } catch {
      setEthBal(0);
      setWethBal(0);
    }
  }, [publicClient, userAddress]);

  useEffect(() => {
    loadWrapBalances();
  }, [loadWrapBalances]);

  // Load burn token metadata
  const loadBurnMeta = useCallback(async () => {
    if (!isAddress(burnTokenAddr)) {
      setBurnMeta(null);
      return;
    }
    try {
      const addr = burnTokenAddr as Address;
      const [sym, dec, sup, bal] = await Promise.all([
        publicClient.readContract({ address: addr, abi: ERC20_TOOL_ABI, functionName: "symbol" }),
        publicClient.readContract({ address: addr, abi: ERC20_TOOL_ABI, functionName: "decimals" }),
        publicClient.readContract({ address: addr, abi: ERC20_TOOL_ABI, functionName: "totalSupply" }),
        userAddress
          ? (publicClient.readContract({
              address: addr,
              abi: ERC20_TOOL_ABI,
              functionName: "balanceOf",
              args: [userAddress],
            }) as Promise<bigint>)
          : Promise.resolve(0n),
      ]);
      const d = Number(dec);
      setBurnMeta({
        symbol: String(sym),
        decimals: d,
        bal: Number(formatUnits(bal, d)),
        supply: Number(formatUnits(sup as bigint, d)),
      });
    } catch {
      setBurnMeta(null);
    }
  }, [publicClient, burnTokenAddr, userAddress]);

  useEffect(() => {
    if (tab === "burn") loadBurnMeta();
  }, [tab, loadBurnMeta]);

  // Handle Wrap / Unwrap
  const handleWrapSubmit = async () => {
    setWrapErr(null);
    setWrapMsg(null);
    setWrapTx(null);
    if (!isConnected || !userAddress) {
      setShowConnectModal(true);
      return;
    }
    const n = Number(wrapAmt);
    if (!Number.isFinite(n) || n <= 0) {
      setWrapErr(t("Enter a valid amount.", "请输入有效数量。"));
      return;
    }
    setWrapBusy(true);
    try {
      if (chainId !== selectedChainId) await switchChain(selectedChainId);
      if (!walletClient) throw new Error("Wallet client not ready");
      const wei = parseEther(wrapAmt);
      const hash =
        wrapDir === "wrap"
          ? await walletClient.writeContract({
              address: WETH_ADDR,
              abi: WETH_ABI,
              functionName: "deposit",
              value: wei,
              account: userAddress,
              chain: walletClient.chain,
            })
          : await walletClient.writeContract({
              address: WETH_ADDR,
              abi: WETH_ABI,
              functionName: "withdraw",
              args: [wei],
              account: userAddress,
              chain: walletClient.chain,
            });
      await publicClient.waitForTransactionReceipt({ hash });
      setWrapTx(hash);
      setWrapMsg(
        wrapDir === "wrap"
          ? t(`Wrapped ${wrapAmt} ETH → WETH`, `已成功封装 ${wrapAmt} ETH → WETH`)
          : t(`Unwrapped ${wrapAmt} WETH → ETH`, `已成功解封 ${wrapAmt} WETH → ETH`)
      );
      setWrapAmt("");
      await loadWrapBalances();
    } catch (e: any) {
      setWrapErr(e?.shortMessage || e?.message || "Transaction failed");
    } finally {
      setWrapBusy(false);
    }
  };

  // Handle Burn
  const handleBurnSubmit = async () => {
    setBurnErr(null);
    setBurnMsg(null);
    setBurnTx(null);
    if (!isConnected || !userAddress) {
      setShowConnectModal(true);
      return;
    }
    if (!isAddress(burnTokenAddr) || !burnMeta) {
      setBurnErr(t("Enter a valid ERC-20 address.", "请输入有效的 ERC-20 合约地址。"));
      return;
    }
    const n = Number(burnAmt);
    if (!Number.isFinite(n) || n <= 0) {
      setBurnErr(t("Enter an amount to burn.", "请输入要销毁的数量。"));
      return;
    }
    setBurnBusy(true);
    try {
      if (chainId !== selectedChainId) await switchChain(selectedChainId);
      if (!walletClient) throw new Error("Wallet client not ready");
      const raw = parseUnits(burnAmt, burnMeta.decimals);
      const hash = await walletClient.writeContract({
        address: burnTokenAddr as Address,
        abi: ERC20_TOOL_ABI,
        functionName: "transfer",
        args: [DEAD_ADDR, raw],
        account: userAddress,
        chain: walletClient.chain,
      });
      await publicClient.waitForTransactionReceipt({ hash });
      setBurnTx(hash);
      setBurnMsg(
        t(
          `Permanently burned ${burnAmt} ${burnMeta.symbol} to 0x…dEaD!`,
          `已永久销毁 ${burnAmt} ${burnMeta.symbol} 至 0x…dEaD！`
        )
      );
      setBurnAmt("");
      await loadBurnMeta();
    } catch (e: any) {
      setBurnErr(e?.shortMessage || e?.message || "Burn failed");
    } finally {
      setBurnBusy(false);
    }
  };

  // Parse Multi-Send rows
  const parsedRecipients = msLines
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const parts = line.split(/[\s,;]+/).filter(Boolean);
      const addr = parts[0] || "";
      const amt = parts[1] || "";
      return { addr, amt, valid: isAddress(addr) && Number(amt) > 0 };
    });

  const handleMultiSend = async () => {
    setMsErr(null);
    setMsProgress(null);
    setMsTxs([]);
    if (!isConnected || !userAddress) {
      setShowConnectModal(true);
      return;
    }
    const validRows = parsedRecipients.filter((r) => r.valid);
    if (validRows.length === 0) {
      setMsErr(t("Add at least one valid line: 0xAddress, amount", "请至少输入一行有效格式：0x地址, 数量"));
      return;
    }
    const targetToken = msAsset === "CUSTOM" ? msCustomAddr.trim() : msAsset;
    if (targetToken !== "ETH" && !isAddress(targetToken)) {
      setMsErr(t("Invalid ERC-20 token address.", "无效的 ERC-20 代币地址。"));
      return;
    }

    setMsBusy(true);
    try {
      if (chainId !== selectedChainId) await switchChain(selectedChainId);
      if (!walletClient) throw new Error("Wallet client not ready");

      let dec = 18;
      if (targetToken !== "ETH") {
        dec = Number(
          await publicClient.readContract({
            address: targetToken as Address,
            abi: ERC20_TOOL_ABI,
            functionName: "decimals",
          })
        );
      }

      const done: { to: string; hash: string }[] = [];
      for (let i = 0; i < validRows.length; i++) {
        const row = validRows[i];
        setMsProgress(t(`Sending ${i + 1} / ${validRows.length}…`, `正在发送 ${i + 1} / ${validRows.length}…`));
        const hash =
          targetToken === "ETH"
            ? await walletClient.sendTransaction({
                to: row.addr as Address,
                value: parseEther(row.amt),
                account: userAddress,
                chain: walletClient.chain,
              })
            : await walletClient.writeContract({
                address: targetToken as Address,
                abi: ERC20_TOOL_ABI,
                functionName: "transfer",
                args: [row.addr as Address, parseUnits(row.amt, dec)],
                account: userAddress,
                chain: walletClient.chain,
              });
        await publicClient.waitForTransactionReceipt({ hash });
        done.push({ to: row.addr, hash });
        setMsTxs([...done]);
      }
      setMsProgress(t(`Completed ${done.length} transfers!`, `已完成全部 ${done.length} 笔发送！`));
    } catch (e: any) {
      setMsErr(e?.shortMessage || e?.message || "Multi-send stopped");
    } finally {
      setMsBusy(false);
    }
  };

  // Token & Pool Inspector
  const handleInspect = useCallback(
    async (addrStr?: string) => {
      const target = (addrStr ?? inspectInput).trim();
      setInspectErr(null);
      if (!isAddress(target)) {
        setInspectErr(t("Enter a valid 0x Ink contract address.", "请输入有效的 Ink 0x 合约地址。"));
        return;
      }
      setInspectLoading(true);
      try {
        const addr = target as Address;
        const [nm, sym, dec, sup, deadBal] = await Promise.all([
          publicClient.readContract({ address: addr, abi: ERC20_TOOL_ABI, functionName: "name" }),
          publicClient.readContract({ address: addr, abi: ERC20_TOOL_ABI, functionName: "symbol" }),
          publicClient.readContract({ address: addr, abi: ERC20_TOOL_ABI, functionName: "decimals" }),
          publicClient.readContract({ address: addr, abi: ERC20_TOOL_ABI, functionName: "totalSupply" }),
          publicClient.readContract({
            address: addr,
            abi: ERC20_TOOL_ABI,
            functionName: "balanceOf",
            args: [DEAD_ADDR],
          }),
        ]);
        const d = Number(dec);
        const anchorsToCheck = [
          { label: "WETH", addr: WETH_ADDR },
          { label: "USDC", addr: USDC_ADDR },
        ];
        const fees = [500, 3000, 10000];
        const calls: any[] = [];
        const meta: { pair: string; fee: string }[] = [];
        for (const anc of anchorsToCheck) {
          if (anc.addr.toLowerCase() === addr.toLowerCase()) continue;
          for (const f of fees) {
            calls.push({
              address: UNISWAP_V3_FACTORY,
              abi: V3_FACTORY_ABI,
              functionName: "getPool",
              args: [addr, anc.addr, f],
            });
            meta.push({
              pair: `${String(sym)} / ${anc.label}`,
              fee: `${(f / 10000).toFixed(f < 1000 ? 2 : 1).replace(/\.0$/, "")}%`,
            });
          }
        }
        const poolRes = await publicClient.multicall({ contracts: calls, allowFailure: true });
        const pools: { pair: string; fee: string; pool: Address }[] = [];
        for (let i = 0; i < poolRes.length; i++) {
          const r = poolRes[i];
          if (r.status === "success" && r.result && String(r.result).toLowerCase() !== ZERO_ADDR) {
            pools.push({ ...meta[i], pool: r.result as Address });
          }
        }
        setInspected({
          address: addr,
          name: String(nm),
          symbol: String(sym),
          decimals: d,
          totalSupply: Number(formatUnits(sup as bigint, d)),
          burned: Number(formatUnits(deadBal as bigint, d)),
          pools,
        });
      } catch (e: any) {
        setInspectErr(e?.shortMessage || e?.message || t("Could not inspect address.", "无法解析该合约地址。"));
        setInspected(null);
      } finally {
        setInspectLoading(false);
      }
    },
    [publicClient, inspectInput, t]
  );

  useEffect(() => {
    if (tab === "inspector" && !inspected) handleInspect(MRDN_ADDR);
  }, [tab, inspected, handleInspect]);

  return (
    <main className="w-full max-w-5xl mx-auto px-4 sm:px-6 pt-10 sm:pt-14 pb-24 space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-violet-50 border border-violet-200 text-[11px] font-semibold text-violet-700">
            <Wrench className="w-3 h-3" />
            {t("Ink Mainnet Utilities", "Ink 主网链上工具箱")}
          </div>
          <h1 className="font-serif text-4xl sm:text-5xl tracking-tight text-[#0B0D12]">
            {t("MERIDIAN Tools", "MERIDIAN 工具箱")}
          </h1>
          <p className="text-sm text-[#525866] max-w-xl">
            {t(
              "Permissionless on-chain utilities for Ink builders and traders: Wrap/Unwrap WETH, permanent token burn, batch airdrop, and Uniswap V4 pool inspector.",
              "专为 Ink 建设者与交易员打造的链上工具：ETH/WETH 封装解封、永久销毁、批量空投分发及 Uniswap V4 池子检测器。"
            )}
          </p>
        </div>
        <Link
          to="/pools"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#0B0D12] text-white text-xs font-semibold hover:bg-[#1F2430] transition self-start sm:self-end shrink-0"
        >
          <Droplets className="w-3.5 h-3.5" />
          {t("Open Add LP", "去添加流动性")}
        </Link>
      </div>

      {/* Tool Selector Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: "wrap", icon: ArrowLeftRight, label: t("Wrap / Unwrap ETH", "ETH ↔ WETH 封装") },
            { id: "burn", icon: Flame, label: t("Burn Token", "销毁代币") },
            { id: "multisend", icon: Send, label: t("Batch Airdrop", "批量空投") },
            { id: "inspector", icon: Search, label: t("Pool Inspector", "池子检测器") },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold border transition ${
                tab === item.id
                  ? "bg-[#0B0D12] text-white border-[#0B0D12]"
                  : "bg-white text-[#525866] border-[#E2E4EA] hover:border-[#0B0D12]/40 hover:text-[#0B0D12]"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Balanced 2-Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-6 items-start">
        <div className="min-w-0">
      {/* 1. Wrap / Unwrap */}
      {tab === "wrap" && (
        <section className="swiss-card rounded-3xl p-5 sm:p-6 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#0B0D12]">
              {wrapDir === "wrap" ? t("Wrap ETH → WETH", "封装 ETH → WETH") : t("Unwrap WETH → ETH", "解封 WETH → ETH")}
            </h2>
            <button
              type="button"
              onClick={() => {
                setWrapDir((d) => (d === "wrap" ? "unwrap" : "wrap"));
                setWrapAmt("");
              }}
              className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#F3F4F6] text-xs font-semibold text-[#0B0D12] hover:bg-[#E6E7EC] transition"
            >
              <ArrowLeftRight className="w-3 h-3" />
              {t("Flip", "切换方向")}
            </button>
          </div>

          <div className="rounded-2xl bg-[#FAFAF8] border border-[#E2E4EA] p-4 space-y-2">
            <div className="flex items-center justify-between text-xs text-[#6B7280]">
              <span className="font-semibold text-[#0B0D12]">{wrapDir === "wrap" ? "ETH" : "WETH"}</span>
              <span className="font-mono">
                {t("Bal:", "余额:")} {fmtNum(wrapDir === "wrap" ? ethBal : wethBal, 5)}
              </span>
            </div>
            <input
              type="number"
              min="0"
              step="any"
              value={wrapAmt}
              onChange={(e) => setWrapAmt(e.target.value)}
              placeholder="0.00"
              className="w-full bg-transparent text-2xl font-bold font-mono text-[#0B0D12] focus:outline-none"
            />
            <div className="flex items-center gap-1.5 pt-1">
              {[0.25, 0.5, 0.75, 1].map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => {
                    const max = wrapDir === "wrap" ? Math.max(0, ethBal - 0.0005) : wethBal;
                    setWrapAmt((max * p).toFixed(6).replace(/0+$/, "").replace(/\.$/, ""));
                  }}
                  className="px-2.5 py-1 rounded-lg bg-white border border-[#E2E4EA] text-[11px] font-mono text-[#525866] hover:text-[#0B0D12]"
                >
                  {p === 1 ? "MAX" : `${p * 100}%`}
                </button>
              ))}
            </div>
          </div>

          {wrapErr && (
            <div className="flex items-center gap-2 text-xs text-red-600">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {wrapErr}
            </div>
          )}
          {wrapMsg && (
            <div className="flex items-center justify-between gap-2 rounded-2xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-800">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" /> {wrapMsg}
              </span>
              {wrapTx && (
                <a
                  href={`${activeChain.blockExplorers.default.url}/tx/${wrapTx}`}
                  target="_blank"
                  rel="noreferrer"
                  className="underline font-mono inline-flex items-center gap-1"
                >
                  Tx <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          )}

          <button
            type="button"
            disabled={wrapBusy}
            onClick={handleWrapSubmit}
            className="w-full swiss-btn-primary py-3 rounded-full text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {wrapBusy && <Loader2 className="w-4 h-4 animate-spin" />}
            {!isConnected
              ? t("Connect Wallet", "连接钱包")
              : wrapDir === "wrap"
                ? t("Wrap ETH", "封装 ETH")
                : t("Unwrap WETH", "解封 WETH")}
          </button>
        </section>
      )}

      {/* 2. Burn Token */}
      {tab === "burn" && (
        <section className="swiss-card rounded-3xl p-5 sm:p-6 max-w-xl space-y-5">
          <div>
            <h2 className="text-base font-bold text-[#0B0D12]">{t("Permanent Token Burn", "代币永久销毁")}</h2>
            <p className="text-xs text-[#6B7280] mt-0.5">
              {t(
                "Sends tokens permanently to 0x0000…dEaD. Irreversible on-chain proof.",
                "将代币永久打入黑洞地址 0x0000…dEaD，链上不可逆销毁证明。"
              )}
            </p>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-semibold text-[#525866]">{t("Token Contract Address", "代币合约地址")}</label>
            <input
              type="text"
              value={burnTokenAddr}
              onChange={(e) => setBurnTokenAddr(e.target.value)}
              placeholder="0x..."
              className="w-full px-3.5 py-2.5 rounded-2xl bg-[#FAFAF8] border border-[#E2E4EA] text-xs font-mono text-[#0B0D12] focus:outline-none focus:border-[#0B0D12]"
            />
            <div className="flex flex-wrap gap-1.5">
              {tokens.slice(0, 5).map((tk) => (
                <button
                  key={tk.address}
                  type="button"
                  onClick={() => setBurnTokenAddr(tk.address)}
                  className="px-2.5 py-1 rounded-full bg-[#F3F4F6] hover:bg-[#E6E7EC] text-[11px] font-semibold text-[#0B0D12]"
                >
                  ${tk.symbol}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-2xl bg-[#FAFAF8] border border-[#E2E4EA] p-4 space-y-2">
            <div className="flex items-center justify-between text-xs text-[#6B7280]">
              <span className="font-semibold text-[#0B0D12]">{burnMeta?.symbol || "ERC-20"}</span>
              <span className="font-mono">
                {t("Bal:", "余额:")} {burnMeta ? fmtNum(burnMeta.bal) : "—"}
              </span>
            </div>
            <input
              type="number"
              min="0"
              step="any"
              value={burnAmt}
              onChange={(e) => setBurnAmt(e.target.value)}
              placeholder="0.00"
              className="w-full bg-transparent text-2xl font-bold font-mono text-[#0B0D12] focus:outline-none"
            />
            {burnMeta && Number(burnAmt) > 0 && burnMeta.supply > 0 && (
              <div className="text-[11px] font-mono text-orange-600">
                ≈ {((Number(burnAmt) / burnMeta.supply) * 100).toFixed(4)}% {t("of total supply", "占总供应量")}
              </div>
            )}
          </div>

          {burnErr && <div className="text-xs text-red-600">{burnErr}</div>}
          {burnMsg && (
            <div className="flex items-center justify-between gap-2 rounded-2xl bg-orange-50 border border-orange-200 px-3.5 py-2.5 text-xs text-orange-800">
              <span>{burnMsg}</span>
              {burnTx && (
                <a
                  href={`${activeChain.blockExplorers.default.url}/tx/${burnTx}`}
                  target="_blank"
                  rel="noreferrer"
                  className="underline font-mono inline-flex items-center gap-1"
                >
                  Tx <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          )}

          <button
            type="button"
            disabled={burnBusy}
            onClick={handleBurnSubmit}
            className="w-full py-3 rounded-full bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition disabled:opacity-50"
          >
            {burnBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Flame className="w-4 h-4" />}
            {!isConnected ? t("Connect Wallet", "连接钱包") : t("Burn Forever", "确认永久销毁")}
          </button>
        </section>
      )}

      {/* 3. Batch Airdrop / Multi-Send */}
      {tab === "multisend" && (
        <section className="swiss-card rounded-3xl p-5 sm:p-6 max-w-2xl space-y-5">
          <div>
            <h2 className="text-base font-bold text-[#0B0D12]">{t("Batch Airdrop / Multi-Send", "批量空投 / 多地址发送")}</h2>
            <p className="text-xs text-[#6B7280] mt-0.5">
              {t(
                "Send ETH or any Ink ERC-20 token to multiple wallets (one per line: 0xAddress, amount).",
                "向多个钱包批量发送 ETH 或任意 Ink ERC-20 代币（每行一条：0x地址, 数量）。"
              )}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {[
              { id: "ETH", label: "ETH" },
              { id: MRDN_ADDR, label: "$MRDN" },
              { id: USDC_ADDR, label: "USDC" },
              { id: "CUSTOM", label: t("Custom ERC-20", "自定义代币") },
            ].map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => setMsAsset(a.id)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition ${
                  msAsset === a.id
                    ? "bg-[#0B0D12] text-white border-[#0B0D12]"
                    : "bg-white text-[#525866] border-[#E2E4EA]"
                }`}
              >
                {a.label}
              </button>
            ))}
          </div>

          {msAsset === "CUSTOM" && (
            <input
              type="text"
              value={msCustomAddr}
              onChange={(e) => setMsCustomAddr(e.target.value)}
              placeholder="0x... ERC-20 address"
              className="w-full px-3.5 py-2.5 rounded-2xl bg-[#FAFAF8] border border-[#E2E4EA] text-xs font-mono text-[#0B0D12] focus:outline-none"
            />
          )}

          <textarea
            rows={6}
            value={msLines}
            onChange={(e) => setMsLines(e.target.value)}
            placeholder={"0x1111...2222, 1000\n0x3333...4444, 2500"}
            className="w-full p-3.5 rounded-2xl bg-[#FAFAF8] border border-[#E2E4EA] text-xs font-mono text-[#0B0D12] focus:outline-none focus:border-[#0B0D12]"
          />

          <div className="flex items-center justify-between text-xs font-mono text-[#6B7280]">
            <span>
              {t("Valid recipients:", "有效地址:")} {parsedRecipients.filter((r) => r.valid).length}
            </span>
            <span>
              {t("Total:", "总计:")}{" "}
              {fmtNum(parsedRecipients.filter((r) => r.valid).reduce((s, r) => s + Number(r.amt), 0))}
            </span>
          </div>

          {msErr && <div className="text-xs text-red-600">{msErr}</div>}
          {msProgress && <div className="text-xs font-semibold text-emerald-700">{msProgress}</div>}
          {msTxs.length > 0 && (
            <div className="space-y-1 max-h-36 overflow-y-auto text-xs font-mono">
              {msTxs.map((tx) => (
                <div key={tx.hash} className="flex items-center justify-between">
                  <span className="text-[#525866]">{shortAddr(tx.to)}</span>
                  <a
                    href={`${activeChain.blockExplorers.default.url}/tx/${tx.hash}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-emerald-700 underline inline-flex items-center gap-1"
                  >
                    {shortAddr(tx.hash)} <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              ))}
            </div>
          )}

          <button
            type="button"
            disabled={msBusy}
            onClick={handleMultiSend}
            className="w-full swiss-btn-primary py-3 rounded-full text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {msBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            {!isConnected ? t("Connect Wallet", "连接钱包") : t("Execute Multi-Send", "开始批量发送")}
          </button>
        </section>
      )}

      {/* 4. Token & Pool Inspector */}
      {tab === "inspector" && (
        <section className="swiss-card rounded-3xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={inspectInput}
              onChange={(e) => setInspectInput(e.target.value)}
              placeholder="0x... Ink ERC-20 address"
              className="flex-1 px-4 py-2.5 rounded-2xl bg-[#FAFAF8] border border-[#E2E4EA] text-xs font-mono text-[#0B0D12] focus:outline-none focus:border-[#0B0D12]"
            />
            <button
              type="button"
              disabled={inspectLoading}
              onClick={() => handleInspect()}
              className="swiss-btn-primary px-5 py-2.5 rounded-2xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0"
            >
              {inspectLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
              {t("Inspect", "检测合约")}
            </button>
          </div>

          {inspectErr && <div className="text-xs text-red-600">{inspectErr}</div>}

          {inspected && (
            <div className="space-y-5 pt-2">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-2xl bg-[#FAFAF8] border border-[#E2E4EA] p-3.5">
                  <div className="text-[11px] text-[#6B7280]">{t("Token", "代币")}</div>
                  <div className="mt-1 text-base font-bold text-[#0B0D12]">${inspected.symbol}</div>
                  <div className="text-[11px] text-[#6B7280] truncate">{inspected.name}</div>
                </div>
                <div className="rounded-2xl bg-[#FAFAF8] border border-[#E2E4EA] p-3.5">
                  <div className="text-[11px] text-[#6B7280]">{t("Total Supply", "总供应量")}</div>
                  <div className="mt-1 text-base font-bold font-mono text-[#0B0D12]">{fmtNum(inspected.totalSupply)}</div>
                  <div className="text-[11px] font-mono text-[#6B7280]">{inspected.decimals} dec</div>
                </div>
                <div className="rounded-2xl bg-[#FAFAF8] border border-[#E2E4EA] p-3.5">
                  <div className="text-[11px] text-[#6B7280]">{t("Burned (0x…dEaD)", "已销毁 (0x…dEaD)")}</div>
                  <div className="mt-1 text-base font-bold font-mono text-orange-600">{fmtNum(inspected.burned)}</div>
                  <div className="text-[11px] font-mono text-[#6B7280]">
                    {inspected.totalSupply > 0 ? ((inspected.burned / inspected.totalSupply) * 100).toFixed(2) : "0.00"}%
                  </div>
                </div>
                <div className="rounded-2xl bg-[#FAFAF8] border border-[#E2E4EA] p-3.5">
                  <div className="text-[11px] text-[#6B7280]">{t("Uniswap V4 Pools", "Uniswap V4 池子")}</div>
                  <div className="mt-1 text-base font-bold font-mono text-emerald-700">{inspected.pools.length}</div>
                  <div className="text-[11px] text-[#6B7280]">{t("WETH / USDC", "WETH / USDC")}</div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold text-[#525866]">{t("Discovered V4 Pools", "已发现的 V4 流动性池")}</div>
                {inspected.pools.length === 0 ? (
                  <div className="text-xs text-[#6B7280]">{t("No WETH/USDC Uniswap V4 pools found yet.", "暂未发现 WETH/USDC 交易对池子。")}</div>
                ) : (
                  <div className="divide-y divide-[#ECEEF2] border border-[#E2E4EA] rounded-2xl overflow-hidden bg-white">
                    {inspected.pools.map((p) => (
                      <div key={p.pool} className="px-4 py-3 flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-[#0B0D12]">{p.pair}</span>
                          <span className="px-2 py-0.5 rounded-full bg-[#F3F4F6] font-mono text-[11px] text-[#525866]">{p.fee}</span>
                        </div>
                        <a
                          href={`${activeChain.blockExplorers.default.url}/address/${p.pool}`}
                          target="_blank"
                          rel="noreferrer"
                          className="font-mono text-[#0B0D12] hover:underline inline-flex items-center gap-1"
                        >
                          {shortAddr(p.pool)} <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      )}
        </div>

        {/* Right Sidebar: Ink Mainnet Quick Reference */}
        <aside className="space-y-4">
          <div className="swiss-card rounded-3xl p-5 space-y-3.5">
            <div className="text-xs font-semibold uppercase tracking-wider text-[#6B7280]">
              {t("Ink Mainnet Contracts", "Ink 主网核心合约")}
            </div>
            <div className="space-y-2.5 text-xs">
              {[
                { label: "WETH", addr: WETH_ADDR },
                { label: "USDC", addr: USDC_ADDR },
                { label: "$MRDN", addr: MRDN_ADDR },
                { label: "V4 Factory", addr: UNISWAP_V3_FACTORY },
              ].map((row) => (
                <div key={row.label} className="flex items-center justify-between gap-2">
                  <span className="text-[#6B7280] font-medium">{row.label}</span>
                  <a
                    href={`${activeChain.blockExplorers.default.url}/address/${row.addr}`}
                    target="_blank"
                    rel="noreferrer"
                    className="font-mono font-semibold text-[#0B0D12] hover:underline inline-flex items-center gap-1"
                  >
                    {shortAddr(row.addr)} <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              ))}
              <div className="pt-2 border-t border-[#ECEEF2] flex items-center justify-between">
                <span className="text-[#6B7280]">{t("Chain ID", "链 ID")}</span>
                <span className="font-mono font-semibold text-[#059669]">57073 · Ink</span>
              </div>
            </div>
          </div>

          <div className="swiss-card rounded-3xl p-5 space-y-2.5 text-xs text-[#525866] leading-relaxed">
            <div className="font-semibold text-[#0B0D12]">
              {t("100% Non-Custodial Utilities", "100% 非托管链上工具")}
            </div>
            <p>
              {t(
                "Every transaction is signed directly by your connected wallet on Ink Mainnet with zero middleman contracts or extra fees.",
                "所有交易均由您的钱包在 Ink 主网直接签名执行，无中间托管合约，不收取额外服务费。"
              )}
            </p>
          </div>
        </aside>
      </div>
    </main>
  );
}
