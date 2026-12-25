import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Check,
  Copy,
  ExternalLink,
  Flame,
  Loader2,
  ShieldCheck,
  Sparkles,
  Wallet,
} from "lucide-react";
import { formatEther, parseAbi } from "viem";
import { useWallet } from "../context/WalletContext";
import { getExplorerUrl } from "../config/chains";

export const GENESIS_PASS_ADDRESS = "0xEbca1e0bBbD42727C7aC9e50f98010C10EA77Ee0" as const;
const MRDN_ADDRESS = "0xe7d95AF2A587407fCEfc732c8755c3A693bf37E6" as const;
const BURN_SINK = "0x000000000000000000000000000000000000dEaD" as const;

export const GENESIS_PASS_ABI = parseAbi([
  "function MAX_SUPPLY() view returns (uint256)",
  "function MAX_PER_WALLET() view returns (uint256)",
  "function totalSupply() view returns (uint256)",
  "function totalMrdnBurned() view returns (uint256)",
  "function ethMintPrice() view returns (uint256)",
  "function mrdnBurnPrice() view returns (uint256)",
  "function mintActive() view returns (bool)",
  "function mintedByWallet(address user) view returns (uint256)",
  "function balanceOf(address owner) view returns (uint256)",
  "function mintWithMRDN(uint256 quantity)",
  "function mintWithETH(uint256 quantity) payable",
]);

const ERC20_ABI = parseAbi([
  "function balanceOf(address owner) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
]);

function formatCompact(n: number): string {
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}K`;
  return n.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

export function MintPage() {
  const {
    address,
    isConnected,
    connect,
    walletClient,
    publicClient,
    selectedChainId,
    chainId,
    switchChain,
  } = useWallet();
  const isWrongChain = isConnected && chainId !== 57073;

  const [payMode, setPayMode] = useState<"MRDN" | "ETH">("MRDN");
  const [qty, setQty] = useState<1 | 2>(1);
  const [totalSupply, setTotalSupply] = useState(0);
  const [maxSupply, setMaxSupply] = useState(333);
  const [ethPriceWei, setEthPriceWei] = useState<bigint>(5_000_000_000_000_000n);
  const [mrdnPriceWei, setMrdnPriceWei] = useState<bigint>(1_000_000n * 10n ** 18n);
  const [totalBurnedWei, setTotalBurnedWei] = useState<bigint>(0n);
  const [mintActive, setMintActive] = useState(true);
  const [mintedCount, setMintedCount] = useState(0);
  const [passBalance, setPassBalance] = useState(0);
  const [mrdnBalanceWei, setMrdnBalanceWei] = useState<bigint>(0n);
  const [mrdnAllowanceWei, setMrdnAllowanceWei] = useState<bigint>(0n);

  const [busy, setBusy] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const refresh = useCallback(async () => {
    if (!publicClient) return;
    try {
      const [ts, ms, ep, mp, tb, active] = await Promise.all([
        publicClient.readContract({ address: GENESIS_PASS_ADDRESS, abi: GENESIS_PASS_ABI, functionName: "totalSupply" }),
        publicClient.readContract({ address: GENESIS_PASS_ADDRESS, abi: GENESIS_PASS_ABI, functionName: "MAX_SUPPLY" }),
        publicClient.readContract({ address: GENESIS_PASS_ADDRESS, abi: GENESIS_PASS_ABI, functionName: "ethMintPrice" }),
        publicClient.readContract({ address: GENESIS_PASS_ADDRESS, abi: GENESIS_PASS_ABI, functionName: "mrdnBurnPrice" }),
        publicClient.readContract({ address: GENESIS_PASS_ADDRESS, abi: GENESIS_PASS_ABI, functionName: "totalMrdnBurned" }),
        publicClient.readContract({ address: GENESIS_PASS_ADDRESS, abi: GENESIS_PASS_ABI, functionName: "mintActive" }),
      ]);
      setTotalSupply(Number(ts));
      setMaxSupply(Number(ms));
      setEthPriceWei(ep);
      setMrdnPriceWei(mp);
      setTotalBurnedWei(tb);
      setMintActive(Boolean(active));

      if (address) {
        const [mc, pb, mb, ma] = await Promise.all([
          publicClient.readContract({
            address: GENESIS_PASS_ADDRESS,
            abi: GENESIS_PASS_ABI,
            functionName: "mintedByWallet",
            args: [address],
          }),
          publicClient.readContract({
            address: GENESIS_PASS_ADDRESS,
            abi: GENESIS_PASS_ABI,
            functionName: "balanceOf",
            args: [address],
          }),
          publicClient.readContract({
            address: MRDN_ADDRESS,
            abi: ERC20_ABI,
            functionName: "balanceOf",
            args: [address],
          }),
          publicClient.readContract({
            address: MRDN_ADDRESS,
            abi: ERC20_ABI,
            functionName: "allowance",
            args: [address, GENESIS_PASS_ADDRESS],
          }),
        ]);
        setMintedCount(Number(mc));
        setPassBalance(Number(pb));
        setMrdnBalanceWei(mb);
        setMrdnAllowanceWei(ma);
      }
    } catch {
      // ignore transient RPC errors
    }
  }, [publicClient, address]);

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 15_000);
    return () => clearInterval(t);
  }, [refresh]);

  const nextId = Math.min(totalSupply + 1, maxSupply);
  const nextTier = nextId <= 33 ? "FOUNDER" : nextId <= 111 ? "VANGUARD" : "GENESIS";
  const nextAccent = nextId <= 33 ? "#F59E0B" : nextId <= 111 ? "#10B981" : "#34D399";
  const serialPadded = String(nextId).padStart(3, "0");

  const requiredMrdnWei = mrdnPriceWei * BigInt(qty);
  const requiredEthWei = ethPriceWei * BigInt(qty);
  const needsApproval = payMode === "MRDN" && mrdnAllowanceWei < requiredMrdnWei;
  const remainingForWallet = Math.max(0, 2 - mintedCount);
  const soldOut = totalSupply >= maxSupply;

  const handleMint = async () => {
    setErr(null);
    setTxHash(null);
    if (!isConnected) {
      connect();
      return;
    }
    if (isWrongChain) {
      await switchChain(57073);
      return;
    }
    if (!walletClient || !publicClient || !address) return;

    try {
      if (payMode === "MRDN") {
        if (mrdnBalanceWei < requiredMrdnWei) {
          setErr(
            `Insufficient $MRDN balance. Need ${formatCompact(Number(formatEther(requiredMrdnWei)))} $MRDN (you have ${formatCompact(Number(formatEther(mrdnBalanceWei)))}).`,
          );
          return;
        }
        if (needsApproval) {
          setBusy("Approving $MRDN…");
          const approveHash = await walletClient.writeContract({
            address: MRDN_ADDRESS,
            abi: ERC20_ABI,
            functionName: "approve",
            args: [GENESIS_PASS_ADDRESS, requiredMrdnWei],
            account: address,
            chain: walletClient.chain,
          });
          await publicClient.waitForTransactionReceipt({ hash: approveHash });
        }
        setBusy("Burning $MRDN & minting pass…");
        const hash = await walletClient.writeContract({
          address: GENESIS_PASS_ADDRESS,
          abi: GENESIS_PASS_ABI,
          functionName: "mintWithMRDN",
          args: [BigInt(qty)],
          account: address,
          chain: walletClient.chain,
        });
        await publicClient.waitForTransactionReceipt({ hash });
        setTxHash(hash);
      } else {
        setBusy("Minting Genesis Pass…");
        const hash = await walletClient.writeContract({
          address: GENESIS_PASS_ADDRESS,
          abi: GENESIS_PASS_ABI,
          functionName: "mintWithETH",
          args: [BigInt(qty)],
          value: requiredEthWei,
          account: address,
          chain: walletClient.chain,
        });
        await publicClient.waitForTransactionReceipt({ hash });
        setTxHash(hash);
      }
      await refresh();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      setErr(msg.includes("User rejected") ? "Transaction rejected in wallet." : msg.slice(0, 180));
    } finally {
      setBusy(null);
    }
  };

  const progressPct = Math.min(100, (totalSupply / Math.max(1, maxSupply)) * 100);

  return (
    <main className="w-full max-w-6xl mx-auto px-4 sm:px-6 pt-10 pb-20 space-y-12">
      {/* Hero Grid */}
      <section className="grid grid-cols-1 lg:grid-cols-[1.05fr_0.95fr] gap-8 items-center">
        {/* Left: Live On-Chain SVG Preview Card */}
        <div className="flex flex-col items-center gap-4">
          <div className="relative w-full max-w-[440px] aspect-square rounded-[36px] bg-[#0B0D12] border border-white/10 shadow-2xl overflow-hidden p-7 flex flex-col justify-between">
            <div
              className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-80 h-80 rounded-full blur-3xl opacity-25"
              style={{ backgroundColor: nextAccent }}
            />
            <div className="relative flex items-center justify-between">
              <span
                className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-[11px] font-mono font-bold tracking-[0.18em] text-white bg-white/[0.06] border"
                style={{ borderColor: `${nextAccent}88` }}
              >
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: nextAccent }} />
                {nextTier}
              </span>
              <span className="text-xs font-mono font-bold text-[#9CA3AF]">
                #{serialPadded} / {maxSupply}
              </span>
            </div>

            <div className="relative flex flex-col items-center gap-4 my-auto">
              <div
                className="w-32 h-32 rounded-[32px] bg-[#11141C] border flex items-center justify-center shadow-lg"
                style={{ borderColor: `${nextAccent}66` }}
              >
                <svg viewBox="0 0 68 68" className="w-20 h-20">
                  <circle cx="34" cy="34" r="21" fill="none" stroke="#FFFFFF" strokeWidth="3.2" />
                  <ellipse cx="34" cy="34" rx="9.2" ry="21" fill="none" stroke="#FFFFFF" strokeWidth="2.6" />
                  <line x1="13" y1="34" x2="55" y2="34" stroke="#FFFFFF" strokeWidth="2.5" />
                  <circle cx="34" cy="34" r="4" fill={nextAccent} />
                </svg>
              </div>
              <div className="text-center space-y-1">
                <div className="text-2xl sm:text-3xl font-bold tracking-[0.22em] text-white">MERIDIAN</div>
                <div
                  className="text-xs font-mono font-bold tracking-[0.26em]"
                  style={{ color: nextAccent }}
                >
                  GENESIS PASS
                </div>
              </div>
            </div>

            <div className="relative pt-4 border-t border-white/10 flex items-center justify-between text-[11px] font-mono text-[#9CA3AF]">
              <span>INK MAINNET · 57073</span>
              <span className="text-[#E5E7EB]">100% ON-CHAIN SVG</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2 text-[11px] font-mono text-[#6B7280]">
            <span className="px-2.5 py-1 rounded-full bg-amber-500/10 text-amber-700 border border-amber-500/20">
              #001–#033 FOUNDER
            </span>
            <span className="px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-700 border border-emerald-500/20">
              #034–#111 VANGUARD
            </span>
            <span className="px-2.5 py-1 rounded-full bg-teal-500/10 text-teal-700 border border-teal-500/20">
              #112–#333 GENESIS
            </span>
          </div>
        </div>

        {/* Right: Mint Panel */}
        <div className="rounded-3xl bg-white border border-[#E2E4EA] p-6 sm:p-8 shadow-sm space-y-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 text-emerald-700 text-[11px] font-mono font-semibold">
              <Sparkles className="w-3.5 h-3.5" />
              <span>ERC-721 · 333 LIMITED SUPPLY · INK MAINNET</span>
            </div>
            <h1 className="font-serif text-3xl sm:text-4xl text-[#0B0D12] leading-tight">
              MERIDIAN Genesis Pass
            </h1>
            <p className="text-sm text-[#525866] leading-relaxed">
              The 333-supply on-chain protocol pass for early MERIDIAN builders and traders on Ink. Mint by permanently
              burning <strong className="text-[#0B0D12]">$MRDN</strong> to{" "}
              <code className="text-xs font-mono bg-[#F3F4F6] px-1.5 py-0.5 rounded">0x…dEaD</code> or with{" "}
              <strong className="text-[#0B0D12]">Native ETH</strong>.
            </p>
          </div>

          {/* Supply Bar */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-mono">
              <span className="text-[#525866]">
                Minted: <strong className="text-[#0B0D12]">{totalSupply}</strong> / {maxSupply}
              </span>
              <span className="text-emerald-700 font-semibold">{maxSupply - totalSupply} left</span>
            </div>
            <div className="h-2.5 rounded-full bg-[#ECEEF2] overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-600 to-emerald-400 transition-all duration-500"
                style={{ width: `${Math.max(progressPct, totalSupply > 0 ? 2 : 0)}%` }}
              />
            </div>
            {totalBurnedWei > 0n && (
              <div className="text-[11px] font-mono text-orange-600 flex items-center gap-1.5">
                <Flame className="w-3.5 h-3.5" />
                <span>{formatCompact(Number(formatEther(totalBurnedWei)))} $MRDN permanently burned via Genesis Pass</span>
              </div>
            )}
          </div>

          {/* Pay Mode Toggle */}
          <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-[#F3F4F6]">
            <button
              type="button"
              onClick={() => {
                setPayMode("MRDN");
                setErr(null);
              }}
              className={`py-2.5 px-3 rounded-xl text-xs font-semibold transition flex items-center justify-center gap-1.5 ${
                payMode === "MRDN"
                  ? "bg-[#0B0D12] text-white shadow-sm"
                  : "text-[#525866] hover:text-[#0B0D12]"
              }`}
            >
              <Flame className="w-3.5 h-3.5 text-orange-400" />
              <span>Burn $MRDN</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setPayMode("ETH");
                setErr(null);
              }}
              className={`py-2.5 px-3 rounded-xl text-xs font-semibold transition flex items-center justify-center gap-1.5 ${
                payMode === "ETH"
                  ? "bg-[#0B0D12] text-white shadow-sm"
                  : "text-[#525866] hover:text-[#0B0D12]"
              }`}
            >
              <Wallet className="w-3.5 h-3.5 text-emerald-400" />
              <span>Pay ETH ({formatEther(ethPriceWei)})</span>
            </button>
          </div>

          {/* Quantity & Cost Summary */}
          <div className="rounded-2xl bg-[#FAFAF8] border border-[#ECEEF2] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#525866]">Quantity (max 2 / wallet)</span>
              <div className="inline-flex items-center gap-1.5">
                {([1, 2] as const).map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setQty(n)}
                    className={`w-9 h-8 rounded-lg text-xs font-mono font-bold transition ${
                      qty === n
                        ? "bg-[#0B0D12] text-white"
                        : "bg-white border border-[#E2E4EA] text-[#525866] hover:text-[#0B0D12]"
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-[#ECEEF2] text-sm">
              <span className="text-[#525866]">Total Cost</span>
              {payMode === "MRDN" ? (
                <span className="font-mono font-bold text-[#0B0D12]">
                  {formatCompact(Number(formatEther(requiredMrdnWei)))} $MRDN{" "}
                  <span className="text-[11px] font-normal text-orange-600">(100% burned)</span>
                </span>
              ) : (
                <span className="font-mono font-bold text-[#0B0D12]">
                  {formatEther(requiredEthWei)} ETH
                </span>
              )}
            </div>

            {isConnected && (
              <div className="flex items-center justify-between text-[11px] font-mono text-[#6B7280]">
                <span>Your $MRDN: {formatCompact(Number(formatEther(mrdnBalanceWei)))}</span>
                <span>Your Passes: {passBalance} (minted {mintedCount}/2)</span>
              </div>
            )}
          </div>

          {/* Primary CTA */}
          <button
            type="button"
            disabled={Boolean(busy) || soldOut || !mintActive || (isConnected && remainingForWallet === 0)}
            onClick={handleMint}
            className="w-full py-3.5 px-5 rounded-2xl bg-[#0B0D12] hover:bg-[#1A1F2B] disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold transition flex items-center justify-center gap-2"
          >
            {busy ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>{busy}</span>
              </>
            ) : !isConnected ? (
              <span>Connect Wallet to Mint</span>
            ) : isWrongChain ? (
              <span>Switch to Ink Mainnet</span>
            ) : soldOut ? (
              <span>Sold Out (333 / 333)</span>
            ) : remainingForWallet === 0 ? (
              <span>Wallet Limit Reached (2 / 2)</span>
            ) : payMode === "MRDN" ? (
              <>
                <Flame className="w-4 h-4 text-orange-400" />
                <span>
                  {needsApproval ? `Approve & Burn ${formatCompact(Number(formatEther(requiredMrdnWei)))} $MRDN` : `Burn $MRDN & Mint ${qty} Pass`}
                </span>
              </>
            ) : (
              <span>
                Mint {qty} Genesis Pass · {formatEther(requiredEthWei)} ETH
              </span>
            )}
          </button>

          {err && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700 break-words">
              {err}
            </div>
          )}

          {txHash && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-800 flex items-center justify-between gap-2">
              <span className="font-medium">Genesis Pass minted on Ink Mainnet!</span>
              <a
                href={getExplorerUrl(selectedChainId, "tx", txHash)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-mono underline shrink-0"
              >
                View Tx <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          )}

          {/* Contract & Burn Sink Links */}
          <div className="pt-2 border-t border-[#ECEEF2] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[#6B7280]">
            <div className="inline-flex items-center gap-1.5">
              <span>Contract:</span>
              <a
                href={getExplorerUrl(selectedChainId, "address", GENESIS_PASS_ADDRESS)}
                target="_blank"
                rel="noreferrer"
                className="text-[#0B0D12] hover:underline"
              >
                {GENESIS_PASS_ADDRESS.slice(0, 8)}…{GENESIS_PASS_ADDRESS.slice(-6)}
              </a>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(GENESIS_PASS_ADDRESS);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                }}
                className="p-1 rounded hover:bg-[#F3F4F6]"
                title="Copy contract address"
              >
                {copied ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
              </button>
            </div>
            <a
              href={getExplorerUrl(selectedChainId, "address", BURN_SINK)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 hover:text-[#0B0D12]"
            >
              Burn Sink: 0x…dEaD <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>
      </section>

      {/* Protocol Perks Grid */}
      <section className="space-y-4">
        <h2 className="font-serif text-2xl sm:text-3xl text-[#0B0D12]">Genesis Pass Perks</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            {
              title: "Verified Profile & .ink Identity Badge",
              desc: "Genesis Pass holders automatically display a verified Genesis Pass badge on their MERIDIAN profile alongside their primary .ink name.",
            },
            {
              title: "Deflationary $MRDN Burn Mechanics",
              desc: "Every pass minted with $MRDN routes 100% of tokens directly to 0x000…dEaD on-chain, reinforcing the MERIDIAN autonomous burn flywheel.",
            },
            {
              title: "Early Access to Wallet & Pro Tools",
              desc: "Priority access to upcoming MERIDIAN Wallet releases, Pro Terminal updates, Custom xStock Basket features, and Ink Builders community perks.",
            },
          ].map((item) => (
            <div key={item.title} className="rounded-2xl bg-white border border-[#E2E4EA] p-5 space-y-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#0B0D12]">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{item.title}</span>
              </div>
              <p className="text-xs text-[#525866] leading-relaxed">{item.desc}</p>
            </div>
          ))}
        </div>
        <div className="text-xs text-[#6B7280]">
          Need $MRDN before burning?{" "}
          <Link to="/swap" className="text-emerald-700 font-semibold hover:underline">
            Swap on MERIDIAN (/swap)
          </Link>{" "}
          or check live protocol burns at{" "}
          <Link to="/burn" className="text-emerald-700 font-semibold hover:underline">
            /burn
          </Link>
          .
        </div>
      </section>
    </main>
  );
}
