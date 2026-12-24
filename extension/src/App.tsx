import { useCallback, useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { isAddress } from "viem";
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Lock,
  Plus,
  RefreshCw,
  Settings,
  Shield,
  Sparkles,
  Trash2,
  Wallet,
} from "lucide-react";
import { MeridianLogo } from "./components/MeridianLogo";
import {
  getNetwork,
  getTokensForChain,
  INK_TOKENS,
  NETWORKS,
  type TokenConfig,
} from "./lib/chains";
import {
  addHdAccount,
  disconnectOrigin,
  getDecryptedVault,
  getWalletStatus,
  lockWallet,
  resolveApproval,
  saveNewVault,
  switchAccount,
  switchChain,
  unlockWallet,
  type WalletStatus,
} from "./lib/bridge";
import {
  executeInkSwap,
  fetchBalances,
  quoteInkSwap,
  sendAsset,
  type TokenBalanceRow,
} from "./lib/onchain";
import { appendActivity, type PendingApproval } from "./lib/storage";
import {
  createNewMnemonic,
  createVaultFromMnemonic,
  createVaultFromPrivateKey,
  getSignerAccount,
} from "./lib/vault";

type TabView = "home" | "send" | "receive" | "swap" | "activity" | "settings" | "privacy";

function shortAddr(addr: string) {
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

function fmtUsd(v: number) {
  if (v >= 1000) return `$${v.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
  return `$${v.toFixed(2)}`;
}

function fmtAmt(s: string) {
  const n = Number(s);
  if (!Number.isFinite(n) || n === 0) return "0";
  if (n < 0.0001) return "<0.0001";
  if (n >= 1000) return n.toLocaleString("en-US", { maximumFractionDigits: 2 });
  return n.toFixed(4).replace(/\.?0+$/, "");
}

function TokenBadge({ token }: { token: TokenConfig }) {
  const [err, setErr] = useState(false);
  if (token.category === "meridian") {
    return <MeridianLogo size={34} />;
  }
  if (token.logo && !err) {
    return (
      <img
        src={token.logo}
        alt={token.symbol}
        onError={() => setErr(true)}
        className="w-[34px] h-[34px] rounded-xl bg-white/5 ring-1 ring-white/10 object-cover shrink-0"
      />
    );
  }
  const grad =
    token.category === "xstock"
      ? "from-violet-500 to-indigo-700"
      : "from-emerald-500 to-teal-700";
  return (
    <div
      className={`w-[34px] h-[34px] rounded-xl bg-gradient-to-br ${grad} flex items-center justify-center font-mono font-bold text-[11px] text-white ring-1 ring-white/15 shrink-0`}
    >
      {token.symbol.replace(/^w/, "").slice(0, 3).toUpperCase()}
    </div>
  );
}

export function App() {
  const [status, setStatus] = useState<WalletStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<TabView>("home");

  // Onboarding state
  const [onboardMode, setOnboardMode] = useState<"welcome" | "create" | "import">("welcome");
  const [draftMnemonic, setDraftMnemonic] = useState<string>("");
  const [importText, setImportText] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Dashboard state
  const [balances, setBalances] = useState<TokenBalanceRow[]>([]);
  const [totalUsd, setTotalUsd] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showAccounts, setShowAccounts] = useState(false);
  const [showNetworks, setShowNetworks] = useState(false);

  // Send state
  const [sendTokenSym, setSendTokenSym] = useState("ETH");
  const [sendTo, setSendTo] = useState("");
  const [sendAmount, setSendAmount] = useState("");
  const [txMsg, setTxMsg] = useState<{ ok: boolean; text: string; hash?: string } | null>(null);

  // Receive QR
  const [qrDataUrl, setQrDataUrl] = useState<string>("");

  // Swap state (Ink V3)
  const [swapInSym, setSwapInSym] = useState("ETH");
  const [swapOutSym, setSwapOutSym] = useState("MRDN");
  const [swapAmountIn, setSwapAmountIn] = useState("");
  const [swapQuote, setSwapQuote] = useState<{
    amountOut: bigint;
    formattedOut: string;
    fee: number;
  } | null>(null);
  const [quoting, setQuoting] = useState(false);

  // Settings reveal
  const [revealedMnemonic, setRevealedMnemonic] = useState<string | null>(null);

  const approvalIdParam = useMemo(() => {
    return new URLSearchParams(window.location.search).get("approval");
  }, []);

  const refreshStatus = useCallback(async () => {
    const s = await getWalletStatus();
    setStatus(s);
    setLoading(false);
  }, []);

  useEffect(() => {
    refreshStatus();
  }, [refreshStatus]);

  const activeNet = useMemo(
    () => getNetwork(status?.chainId || 57073),
    [status?.chainId]
  );

  const activeApproval: PendingApproval | undefined = useMemo(() => {
    if (!status?.pendingApprovals?.length) return undefined;
    if (approvalIdParam) {
      return status.pendingApprovals.find((a) => a.id === approvalIdParam);
    }
    return status.pendingApprovals[0];
  }, [status?.pendingApprovals, approvalIdParam]);

  const refreshBalances = useCallback(async () => {
    if (!status?.unlocked || !status.activeAddress) return;
    setRefreshing(true);
    try {
      const res = await fetchBalances(status.activeAddress, status.chainId);
      setBalances(res.rows);
      setTotalUsd(res.totalUsd);
    } finally {
      setRefreshing(false);
    }
  }, [status?.unlocked, status?.activeAddress, status?.chainId]);

  useEffect(() => {
    if (status?.unlocked && status.activeAddress) {
      refreshBalances();
    }
  }, [status?.unlocked, status?.activeAddress, status?.chainId, refreshBalances]);

  useEffect(() => {
    if (tab === "receive" && status?.activeAddress) {
      QRCode.toDataURL(status.activeAddress, {
        width: 196,
        margin: 1,
        color: { dark: "#070A10", light: "#FFFFFF" },
      })
        .then(setQrDataUrl)
        .catch(() => {});
    }
  }, [tab, status?.activeAddress]);

  // Live Ink V3 Quote
  useEffect(() => {
    if (tab !== "swap" || status?.chainId !== 57073) {
      setSwapQuote(null);
      return;
    }
    const amt = Number(swapAmountIn);
    if (!amt || amt <= 0) {
      setSwapQuote(null);
      return;
    }
    const tIn = INK_TOKENS.find((t) => t.symbol === swapInSym);
    const tOut = INK_TOKENS.find((t) => t.symbol === swapOutSym);
    if (!tIn || !tOut) return;

    let cancelled = false;
    setQuoting(true);
    const timer = setTimeout(async () => {
      try {
        const q = await quoteInkSwap({ tokenIn: tIn, tokenOut: tOut, amountIn: swapAmountIn });
        if (!cancelled) setSwapQuote(q);
      } catch {
        if (!cancelled) setSwapQuote(null);
      } finally {
        if (!cancelled) setQuoting(false);
      }
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [tab, status?.chainId, swapInSym, swapOutSym, swapAmountIn]);

  const copyAddress = () => {
    if (!status?.activeAddress) return;
    navigator.clipboard.writeText(status.activeAddress);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleCreateWallet = async () => {
    setAuthError(null);
    if (password.length < 6) {
      setAuthError("Password must be at least 6 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setAuthError("Passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      const vault = createVaultFromMnemonic(draftMnemonic);
      await saveNewVault(vault, password);
      setPassword("");
      setConfirmPassword("");
      setDraftMnemonic("");
      await refreshStatus();
    } catch (e) {
      setAuthError(e instanceof Error ? e.message : "Failed to create wallet");
    } finally {
      setBusy(false);
    }
  };

  const handleImportWallet = async () => {
    setAuthError(null);
    const raw = importText.trim();
    if (!raw) {
      setAuthError("Enter a 12/24-word recovery phrase or 0x private key.");
      return;
    }
    if (password.length < 6) {
      setAuthError("Password must be at least 6 characters.");
      return;
    }
    setBusy(true);
    try {
      const isMnemonic = raw.split(/\s+/).length >= 12;
      const vault = isMnemonic
        ? createVaultFromMnemonic(raw)
        : createVaultFromPrivateKey(raw);
      await saveNewVault(vault, password);
      setImportText("");
      setPassword("");
      await refreshStatus();
    } catch (e) {
      setAuthError(e instanceof Error ? e.message : "Invalid recovery phrase or key");
    } finally {
      setBusy(false);
    }
  };

  const handleUnlock = async () => {
    setAuthError(null);
    setBusy(true);
    try {
      await unlockWallet(password);
      setPassword("");
      await refreshStatus();
    } catch {
      setAuthError("Incorrect password.");
    } finally {
      setBusy(false);
    }
  };

  const handleSend = async () => {
    setTxMsg(null);
    if (!isAddress(sendTo)) {
      setTxMsg({ ok: false, text: "Enter a valid 0x recipient address." });
      return;
    }
    if (!Number(sendAmount) || Number(sendAmount) <= 0) {
      setTxMsg({ ok: false, text: "Enter a valid amount." });
      return;
    }
    setBusy(true);
    try {
      const vault = await getDecryptedVault();
      const account = getSignerAccount(vault);
      const token =
        getTokensForChain(activeNet.id).find((t) => t.symbol === sendTokenSym) ||
        getTokensForChain(activeNet.id)[0];
      const hash = await sendAsset({
        account,
        chainId: activeNet.id,
        token,
        to: sendTo as `0x${string}`,
        amount: sendAmount,
      });
      await appendActivity({
        id: `${Date.now()}`,
        type: "send",
        title: `Sent ${sendAmount} ${token.symbol}`,
        subtitle: `To ${shortAddr(sendTo)}`,
        hash,
        chainId: activeNet.id,
        timestamp: Date.now(),
        status: "confirmed",
      });
      setTxMsg({ ok: true, text: `Sent ${sendAmount} ${token.symbol}`, hash });
      setSendAmount("");
      setSendTo("");
      await refreshStatus();
      refreshBalances();
    } catch (e) {
      setTxMsg({ ok: false, text: e instanceof Error ? e.message : "Transaction failed" });
    } finally {
      setBusy(false);
    }
  };

  const handleSwap = async () => {
    setTxMsg(null);
    if (!swapQuote) return;
    const tIn = INK_TOKENS.find((t) => t.symbol === swapInSym);
    const tOut = INK_TOKENS.find((t) => t.symbol === swapOutSym);
    if (!tIn || !tOut) return;
    setBusy(true);
    try {
      const vault = await getDecryptedVault();
      const account = getSignerAccount(vault);
      // 1% slippage tolerance
      const minOut = (swapQuote.amountOut * 99n) / 100n;
      const hash = await executeInkSwap({
        account,
        tokenIn: tIn,
        tokenOut: tOut,
        amountIn: swapAmountIn,
        amountOutMin: minOut,
        fee: swapQuote.fee,
      });
      await appendActivity({
        id: `${Date.now()}`,
        type: "swap",
        title: `Swap ${swapAmountIn} ${tIn.symbol} → ${tOut.symbol}`,
        subtitle: `~${fmtAmt(swapQuote.formattedOut)} ${tOut.symbol} via Ink V3`,
        hash,
        chainId: 57073,
        timestamp: Date.now(),
        status: "confirmed",
      });
      setTxMsg({
        ok: true,
        text: `Swapped ${swapAmountIn} ${tIn.symbol} → ${tOut.symbol}`,
        hash,
      });
      setSwapAmountIn("");
      setSwapQuote(null);
      await refreshStatus();
      refreshBalances();
    } catch (e) {
      setTxMsg({ ok: false, text: e instanceof Error ? e.message : "Swap failed" });
    } finally {
      setBusy(false);
    }
  };

  if (loading || !status) {
    return (
      <div className="h-[600px] flex flex-col items-center justify-center bg-[#070A10] gap-3">
        <MeridianLogo size={48} />
        <p className="text-xs font-mono text-slate-400 tracking-wider">MERIDIAN WALLET</p>
      </div>
    );
  }

  // 1. ONBOARDING (No vault yet)
  if (!status.hasVault) {
    return (
      <div className="h-[600px] bg-[#070A10] text-white flex flex-col p-5 overflow-y-auto">
        <div className="flex items-center gap-2.5 mb-5">
          <MeridianLogo size={34} />
          <div>
            <div className="font-mono font-extrabold text-sm tracking-tight flex items-center gap-1.5">
              MERIDIAN <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400">WALLET</span>
            </div>
            <div className="text-[11px] text-slate-400">Ink Mainnet & EVM · Non-Custodial</div>
          </div>
        </div>

        {onboardMode === "welcome" && (
          <div className="flex-1 flex flex-col justify-between">
            <div className="space-y-4 mt-4">
              <div className="rounded-2xl bg-gradient-to-br from-[#0F1522] to-[#0B0E14] border border-white/10 p-5 space-y-3">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-[11px] font-mono text-emerald-400">
                  <Sparkles className="w-3 h-3" /> BUILT FOR INK MAINNET
                </div>
                <h1 className="text-xl font-bold tracking-tight leading-snug">
                  One non-custodial wallet for Ink, xStocks & DeFi.
                </h1>
                <p className="text-xs text-slate-400 leading-relaxed">
                  AES-256-GCM encrypted local vault, native Uniswap V3 swaps, EIP-6963 dApp support, and Private Balance (V2) ready.
                </p>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center">
                {[
                  { label: "Vault", val: "AES-256" },
                  { label: "Chains", val: "Ink + 4 EVM" },
                  { label: "dApps", val: "EIP-6963" },
                ].map((x) => (
                  <div key={x.label} className="rounded-xl bg-white/[0.03] border border-white/10 py-2.5">
                    <div className="text-xs font-mono font-bold text-white">{x.val}</div>
                    <div className="text-[10px] text-slate-500">{x.label}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-2.5 pt-4">
              <button
                onClick={() => {
                  setDraftMnemonic(createNewMnemonic());
                  setAuthError(null);
                  setOnboardMode("create");
                }}
                className="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#070A10] font-semibold text-sm transition"
              >
                Create New Wallet
              </button>
              <button
                onClick={() => {
                  setAuthError(null);
                  setOnboardMode("import");
                }}
                className="w-full py-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-white font-semibold text-sm transition"
              >
                Import Seed Phrase / Private Key
              </button>
            </div>
          </div>
        )}

        {onboardMode === "create" && (
          <div className="flex-1 flex flex-col justify-between space-y-3">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold">Save Your Recovery Phrase</h2>
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(draftMnemonic);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  }}
                  className="text-[11px] font-mono text-emerald-400 flex items-center gap-1 hover:text-emerald-300"
                >
                  {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  {copied ? "Copied" : "Copy"}
                </button>
              </div>
              <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-[#0B0E14] border border-white/10 p-3">
                {draftMnemonic.split(" ").map((w, i) => (
                  <div key={i} className="text-[11px] font-mono bg-white/[0.04] rounded-lg px-2 py-1.5">
                    <span className="text-slate-500 mr-1">{i + 1}.</span>
                    <span className="text-slate-100">{w}</span>
                  </div>
                ))}
              </div>
              <div className="space-y-2">
                <input
                  type="password"
                  placeholder="Create unlock password (min 6 chars)"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-white/5 border border-white/10 text-xs focus:outline-none focus:border-emerald-500"
                />
                <input
                  type="password"
                  placeholder="Confirm password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-white/5 border border-white/10 text-xs focus:outline-none focus:border-emerald-500"
                />
              </div>
              {authError && <p className="text-xs text-rose-400">{authError}</p>}
            </div>

            <div className="flex gap-2">
              <button
                onClick={() => setOnboardMode("welcome")}
                className="px-4 py-2.5 rounded-xl bg-white/5 text-xs text-slate-300 hover:bg-white/10"
              >
                Back
              </button>
              <button
                disabled={busy}
                onClick={handleCreateWallet}
                className="flex-1 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-[#070A10] font-semibold text-xs"
              >
                {busy ? "Encrypting Vault..." : "I Saved It — Launch Wallet"}
              </button>
            </div>
          </div>
        )}

        {onboardMode === "import" && (
          <div className="flex-1 flex flex-col justify-between space-y-3">
            <div className="space-y-3">
              <h2 className="text-sm font-bold">Import Existing Wallet</h2>
              <textarea
                rows={4}
                placeholder="Paste 12/24-word recovery phrase OR 0x private key..."
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                className="w-full p-3 rounded-xl bg-[#0B0E14] border border-white/10 text-xs font-mono focus:outline-none focus:border-emerald-500 resize-none"
              />
              <input
                type="password"
                placeholder="Create unlock password (min 6 chars)"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-white/5 border border-white/10 text-xs focus:outline-none focus:border-emerald-500"
              />
              {authError && <p className="text-xs text-rose-400">{authError}</p>}
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => setOnboardMode("welcome")}
                className="px-4 py-2.5 rounded-xl bg-white/5 text-xs text-slate-300 hover:bg-white/10"
              >
                Back
              </button>
              <button
                disabled={busy}
                onClick={handleImportWallet}
                className="flex-1 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-[#070A10] font-semibold text-xs"
              >
                {busy ? "Importing..." : "Import & Encrypt"}
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // 2. LOCK SCREEN
  if (!status.unlocked) {
    return (
      <div className="h-[600px] bg-[#070A10] text-white flex flex-col items-center justify-center p-6">
        <div className="w-full space-y-5 text-center">
          <div className="flex justify-center">
            <MeridianLogo size={56} />
          </div>
          <div>
            <h1 className="font-mono font-extrabold text-lg tracking-tight">MERIDIAN WALLET</h1>
            <p className="text-xs text-slate-400 mt-1">
              {status.activeAddress ? shortAddr(status.activeAddress) : "Vault locked"}
            </p>
          </div>
          <div className="space-y-2.5 text-left">
            <input
              type="password"
              placeholder="Enter password to unlock"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleUnlock()}
              autoFocus
              className="w-full px-3.5 py-3 rounded-xl bg-white/5 border border-white/10 text-sm focus:outline-none focus:border-emerald-500"
            />
            {authError && <p className="text-xs text-rose-400">{authError}</p>}
            <button
              disabled={busy}
              onClick={handleUnlock}
              className="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-[#070A10] font-bold text-sm transition"
            >
              {busy ? "Unlocking..." : "Unlock Wallet"}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 3. DAPP APPROVAL SCREEN (when a dApp requests connect / sign / tx)
  if (activeApproval) {
    const host = (() => {
      try {
        return new URL(activeApproval.origin).hostname;
      } catch {
        return activeApproval.origin;
      }
    })();

    const handleDecision = async (approved: boolean) => {
      setBusy(true);
      try {
        await resolveApproval(activeApproval.id, approved);
        if (approvalIdParam) {
          window.close();
        } else {
          await refreshStatus();
        }
      } finally {
        setBusy(false);
      }
    };

    return (
      <div className="h-[600px] bg-[#070A10] text-white flex flex-col justify-between p-5">
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <MeridianLogo size={26} />
              <span className="font-mono font-bold text-xs">MERIDIAN APPROVAL</span>
            </div>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-violet-500/20 text-violet-300">
              {activeNet.name}
            </span>
          </div>

          <div className="rounded-2xl bg-[#0B0E14] border border-white/10 p-4 space-y-2">
            <div className="text-[11px] text-slate-400">Requesting Site</div>
            <div className="font-mono font-bold text-sm text-white break-all">{host}</div>
            <div className="inline-block text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400">
              {activeApproval.method}
            </div>
          </div>

          <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-4 space-y-2 max-h-[260px] overflow-y-auto">
            <div className="text-[11px] text-slate-400">Details</div>
            <pre className="text-[11px] font-mono text-slate-200 whitespace-pre-wrap break-all">
              {activeApproval.method === "eth_requestAccounts"
                ? `Allow ${host} to view your active address (${status.activeAddress}) and request transactions.`
                : JSON.stringify(activeApproval.params, null, 2)}
            </pre>
          </div>
        </div>

        <div className="flex gap-2.5">
          <button
            disabled={busy}
            onClick={() => handleDecision(false)}
            className="flex-1 py-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-sm font-semibold text-slate-300"
          >
            Reject
          </button>
          <button
            disabled={busy}
            onClick={() => handleDecision(true)}
            className="flex-1 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#070A10] text-sm font-bold"
          >
            {busy ? "Signing..." : "Approve"}
          </button>
        </div>
      </div>
    );
  }

  const activeAccountMeta =
    status.accounts.find((a) => a.address.toLowerCase() === status.activeAddress?.toLowerCase()) ||
    status.accounts[0];

  // 4. MAIN OBSIDIAN DASHBOARD
  return (
    <div className="h-[600px] bg-[#070A10] text-white flex flex-col relative">
      {/* Top Bar */}
      <header className="px-4 py-3 border-b border-white/10 flex items-center justify-between bg-[#0B0E14]">
        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              setShowAccounts((v) => !v);
              setShowNetworks(false);
            }}
            className="flex items-center gap-2 px-2 py-1 rounded-xl hover:bg-white/5 transition"
          >
            <MeridianLogo size={26} />
            <div className="text-left">
              <div className="text-xs font-semibold leading-tight flex items-center gap-1">
                {activeAccountMeta?.name || "Account 1"}
                <ChevronDown className="w-3 h-3 text-slate-400" />
              </div>
              <div className="text-[10px] font-mono text-slate-400">
                {status.activeAddress ? shortAddr(status.activeAddress) : ""}
              </div>
            </div>
          </button>
          <button
            onClick={copyAddress}
            title="Copy address"
            className="p-1.5 rounded-lg hover:bg-white/5 text-slate-400 hover:text-white"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={() => {
              setShowNetworks((v) => !v);
              setShowAccounts(false);
            }}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-mono"
          >
            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: activeNet.accent }} />
            {activeNet.shortName}
            <ChevronDown className="w-3 h-3 text-slate-400" />
          </button>
          <button
            onClick={async () => {
              await lockWallet();
              await refreshStatus();
            }}
            title="Lock wallet"
            className="p-1.5 rounded-xl hover:bg-white/5 text-slate-400 hover:text-white"
          >
            <Lock className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* Account Switcher Dropdown */}
      {showAccounts && (
        <div className="absolute top-[56px] left-3 right-3 z-30 rounded-2xl bg-[#0F141F] border border-white/15 shadow-2xl p-2 space-y-1">
          {status.accounts.map((acc) => {
            const active = acc.address.toLowerCase() === status.activeAddress?.toLowerCase();
            return (
              <button
                key={acc.address}
                onClick={async () => {
                  await switchAccount(acc.address);
                  setShowAccounts(false);
                  await refreshStatus();
                }}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-left text-xs ${
                  active ? "bg-emerald-500/15 text-emerald-300" : "hover:bg-white/5 text-slate-200"
                }`}
              >
                <div>
                  <div className="font-semibold">{acc.name}</div>
                  <div className="text-[10px] font-mono text-slate-400">{shortAddr(acc.address)}</div>
                </div>
                {active && <Check className="w-3.5 h-3.5 text-emerald-400" />}
              </button>
            );
          })}
          <button
            onClick={async () => {
              try {
                await addHdAccount();
                setShowAccounts(false);
                await refreshStatus();
              } catch {
                // imported-only wallet
              }
            }}
            className="w-full flex items-center justify-center gap-1.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-semibold text-emerald-400"
          >
            <Plus className="w-3.5 h-3.5" /> Add HD Account
          </button>
        </div>
      )}

      {/* Network Switcher Dropdown */}
      {showNetworks && (
        <div className="absolute top-[56px] right-3 w-48 z-30 rounded-2xl bg-[#0F141F] border border-white/15 shadow-2xl p-1.5 space-y-0.5">
          {NETWORKS.map((n) => {
            const active = n.id === activeNet.id;
            return (
              <button
                key={n.id}
                onClick={async () => {
                  await switchChain(n.id);
                  setShowNetworks(false);
                  await refreshStatus();
                }}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs ${
                  active ? "bg-white/10 text-white font-semibold" : "hover:bg-white/5 text-slate-300"
                }`}
              >
                <span className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: n.accent }} />
                  {n.name}
                </span>
                {active && <Check className="w-3.5 h-3.5 text-emerald-400" />}
              </button>
            );
          })}
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
        {tab === "home" && (
          <>
            {/* Portfolio Card */}
            <div className="rounded-2xl bg-gradient-to-br from-[#0F1624] via-[#0B0F19] to-[#0B0E14] border border-white/10 p-4 space-y-4">
              <div className="flex items-start justify-between">
                <div>
                  <div className="text-[11px] font-mono text-slate-400 uppercase tracking-wider">
                    Total Balance · {activeNet.shortName}
                  </div>
                  <div className="text-3xl font-mono font-extrabold tracking-tight mt-0.5">
                    {fmtUsd(totalUsd)}
                  </div>
                </div>
                <button
                  onClick={refreshBalances}
                  className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white"
                  title="Refresh balances"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin text-emerald-400" : ""}`} />
                </button>
              </div>

              <div className="grid grid-cols-4 gap-2">
                {[
                  { label: "Receive", icon: ArrowDownLeft, next: "receive" as TabView },
                  { label: "Send", icon: ArrowUpRight, next: "send" as TabView },
                  { label: "Swap", icon: ArrowLeftRight, next: "swap" as TabView },
                  { label: "Shield", icon: Shield, next: "privacy" as TabView },
                ].map((act) => {
                  const Icon = act.icon;
                  return (
                    <button
                      key={act.label}
                      onClick={() => {
                        setTxMsg(null);
                        setTab(act.next);
                      }}
                      className="flex flex-col items-center gap-1.5 py-2.5 rounded-xl bg-white/[0.04] hover:bg-emerald-500/15 border border-white/10 hover:border-emerald-500/30 transition group"
                    >
                      <Icon className="w-4 h-4 text-emerald-400 group-hover:scale-110 transition" />
                      <span className="text-[11px] font-medium text-slate-200">{act.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Token List */}
            <div className="space-y-2">
              <div className="flex items-center justify-between px-1">
                <span className="text-[11px] font-mono text-slate-400 uppercase tracking-wider">
                  Assets & xStocks
                </span>
                <a
                  href={`${activeNet.explorerUrl}/address/${status.activeAddress}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[11px] text-emerald-400 hover:underline flex items-center gap-1"
                >
                  Explorer <ExternalLink className="w-3 h-3" />
                </a>
              </div>

              <div className="space-y-1.5">
                {balances.map((row) => (
                  <div
                    key={row.token.symbol}
                    onClick={() => {
                      setSendTokenSym(row.token.symbol);
                      setTxMsg(null);
                      setTab("send");
                    }}
                    className="flex items-center justify-between px-3 py-2.5 rounded-xl bg-[#0B0E14] hover:bg-white/[0.05] border border-white/[0.07] cursor-pointer transition"
                  >
                    <div className="flex items-center gap-2.5">
                      <TokenBadge token={row.token} />
                      <div>
                        <div className="text-xs font-bold flex items-center gap-1.5">
                          {row.token.symbol}
                          {row.token.category === "xstock" && (
                            <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-300">
                              xStock
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400">{row.token.name}</div>
                      </div>
                    </div>
                    <div className="text-right font-mono">
                      <div className="text-xs font-bold text-white">{fmtAmt(row.formatted)}</div>
                      <div className="text-[11px] text-slate-400">{fmtUsd(row.valueUsd)}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}

        {tab === "send" && (
          <div className="space-y-3">
            <h2 className="text-sm font-bold">Send on {activeNet.name}</h2>
            <div className="space-y-2.5 rounded-2xl bg-[#0B0E14] border border-white/10 p-4">
              <div>
                <label className="text-[11px] text-slate-400">Token</label>
                <select
                  value={sendTokenSym}
                  onChange={(e) => setSendTokenSym(e.target.value)}
                  className="mt-1 w-full px-3 py-2.5 rounded-xl bg-[#111622] border border-white/10 text-xs font-mono focus:outline-none focus:border-emerald-500"
                >
                  {getTokensForChain(activeNet.id).map((t) => (
                    <option key={t.symbol} value={t.symbol}>
                      {t.symbol} — {t.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[11px] text-slate-400">Recipient Address</label>
                <input
                  value={sendTo}
                  onChange={(e) => setSendTo(e.target.value)}
                  placeholder="0x..."
                  className="mt-1 w-full px-3 py-2.5 rounded-xl bg-white/5 border border-white/10 text-xs font-mono focus:outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <div className="flex items-center justify-between">
                  <label className="text-[11px] text-slate-400">Amount</label>
                  <button
                    onClick={() => {
                      const row = balances.find((b) => b.token.symbol === sendTokenSym);
                      if (row) setSendAmount(row.formatted);
                    }}
                    className="text-[10px] font-mono text-emerald-400 hover:underline"
                  >
                    MAX ({fmtAmt(balances.find((b) => b.token.symbol === sendTokenSym)?.formatted || "0")})
                  </button>
                </div>
                <input
                  type="number"
                  step="any"
                  value={sendAmount}
                  onChange={(e) => setSendAmount(e.target.value)}
                  placeholder="0.0"
                  className="mt-1 w-full px-3 py-2.5 rounded-xl bg-white/5 border border-white/10 text-sm font-mono focus:outline-none focus:border-emerald-500"
                />
              </div>
              <button
                disabled={busy}
                onClick={handleSend}
                className="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-[#070A10] font-bold text-xs"
              >
                {busy ? "Broadcasting..." : `Send ${sendTokenSym}`}
              </button>
            </div>
            {txMsg && (
              <div
                className={`rounded-xl p-3 text-xs border ${
                  txMsg.ok
                    ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                    : "bg-rose-500/10 border-rose-500/30 text-rose-300"
                }`}
              >
                <div>{txMsg.text}</div>
                {txMsg.hash && (
                  <a
                    href={`${activeNet.explorerUrl}/tx/${txMsg.hash}`}
                    target="_blank"
                    rel="noreferrer"
                    className="underline font-mono text-[11px] mt-1 inline-flex items-center gap-1"
                  >
                    View on Explorer <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            )}
          </div>
        )}

        {tab === "receive" && (
          <div className="space-y-4 text-center">
            <h2 className="text-sm font-bold text-left">Receive on {activeNet.name}</h2>
            <div className="rounded-2xl bg-[#0B0E14] border border-white/10 p-5 flex flex-col items-center gap-4">
              {qrDataUrl ? (
                <img src={qrDataUrl} alt="Wallet QR" className="w-48 h-48 rounded-2xl bg-white p-2" />
              ) : (
                <div className="w-48 h-48 rounded-2xl bg-white/5 animate-pulse" />
              )}
              <div className="w-full rounded-xl bg-white/[0.04] border border-white/10 p-3 font-mono text-[11px] text-slate-200 break-all">
                {status.activeAddress}
              </div>
              <button
                onClick={copyAddress}
                className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#070A10] font-bold text-xs flex items-center justify-center gap-1.5"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? "Address Copied" : "Copy Address"}
              </button>
              <p className="text-[11px] text-slate-400">
                Send only EVM-compatible assets ({activeNet.name}) to this address.
              </p>
            </div>
          </div>
        )}

        {tab === "swap" && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold">Ink Native V3 Swap</h2>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400">
                SwapRouter02
              </span>
            </div>

            {activeNet.id !== 57073 ? (
              <div className="rounded-2xl bg-[#0B0E14] border border-white/10 p-5 text-center space-y-3">
                <p className="text-xs text-slate-300">
                  Built-in Uniswap V3 Swap runs natively on Ink Mainnet.
                </p>
                <button
                  onClick={async () => {
                    await switchChain(57073);
                    await refreshStatus();
                  }}
                  className="px-4 py-2 rounded-xl bg-emerald-500 text-[#070A10] font-bold text-xs"
                >
                  Switch to Ink Mainnet
                </button>
              </div>
            ) : (
              <div className="rounded-2xl bg-[#0B0E14] border border-white/10 p-4 space-y-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[11px] text-slate-400">You Pay</span>
                    <button
                      onClick={() => {
                        const r = balances.find((b) => b.token.symbol === swapInSym);
                        if (r) setSwapAmountIn(r.formatted);
                      }}
                      className="text-[10px] font-mono text-emerald-400"
                    >
                      Bal: {fmtAmt(balances.find((b) => b.token.symbol === swapInSym)?.formatted || "0")}
                    </button>
                  </div>
                  <div className="flex gap-2">
                    <select
                      value={swapInSym}
                      onChange={(e) => setSwapInSym(e.target.value)}
                      className="w-28 px-2.5 py-2.5 rounded-xl bg-[#111622] border border-white/10 text-xs font-mono"
                    >
                      {INK_TOKENS.map((t) => (
                        <option key={t.symbol} value={t.symbol}>{t.symbol}</option>
                      ))}
                    </select>
                    <input
                      type="number"
                      step="any"
                      value={swapAmountIn}
                      onChange={(e) => setSwapAmountIn(e.target.value)}
                      placeholder="0.0"
                      className="flex-1 px-3 py-2.5 rounded-xl bg-white/5 border border-white/10 text-sm font-mono text-right focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                <div className="flex justify-center">
                  <button
                    onClick={() => {
                      const a = swapInSym;
                      setSwapInSym(swapOutSym);
                      setSwapOutSym(a);
                    }}
                    className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-emerald-400"
                  >
                    <ArrowLeftRight className="w-3.5 h-3.5 rotate-90" />
                  </button>
                </div>

                <div>
                  <div className="text-[11px] text-slate-400 mb-1">You Receive (Est.)</div>
                  <div className="flex gap-2">
                    <select
                      value={swapOutSym}
                      onChange={(e) => setSwapOutSym(e.target.value)}
                      className="w-28 px-2.5 py-2.5 rounded-xl bg-[#111622] border border-white/10 text-xs font-mono"
                    >
                      {INK_TOKENS.map((t) => (
                        <option key={t.symbol} value={t.symbol}>{t.symbol}</option>
                      ))}
                    </select>
                    <div className="flex-1 px-3 py-2.5 rounded-xl bg-white/[0.03] border border-white/10 text-sm font-mono text-right text-emerald-300">
                      {quoting ? "Quoting..." : swapQuote ? fmtAmt(swapQuote.formattedOut) : "0.0"}
                    </div>
                  </div>
                </div>

                {swapQuote && (
                  <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 px-1">
                    <span>Pool Fee Tier: {(swapQuote.fee / 10000).toFixed(2)}%</span>
                    <span>Slippage: 1.0%</span>
                  </div>
                )}

                <button
                  disabled={busy || !swapQuote}
                  onClick={handleSwap}
                  className="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-[#070A10] font-bold text-xs"
                >
                  {busy ? "Swapping on Ink..." : `Swap ${swapInSym} → ${swapOutSym}`}
                </button>
              </div>
            )}

            {txMsg && (
              <div
                className={`rounded-xl p-3 text-xs border ${
                  txMsg.ok
                    ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                    : "bg-rose-500/10 border-rose-500/30 text-rose-300"
                }`}
              >
                <div>{txMsg.text}</div>
                {txMsg.hash && (
                  <a
                    href={`${activeNet.explorerUrl}/tx/${txMsg.hash}`}
                    target="_blank"
                    rel="noreferrer"
                    className="underline font-mono text-[11px] mt-1 inline-flex items-center gap-1"
                  >
                    View on Ink Explorer <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            )}
          </div>
        )}

        {tab === "privacy" && (
          <div className="space-y-3">
            <h2 className="text-sm font-bold flex items-center gap-2">
              <Shield className="w-4 h-4 text-emerald-400" /> Private Balance (MERIDIAN V2)
            </h2>
            <div className="rounded-2xl bg-gradient-to-br from-emerald-500/10 via-[#0B0E14] to-violet-500/10 border border-emerald-500/25 p-5 space-y-3">
              <span className="inline-block text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300">
                ROADMAP · PHASE 2
              </span>
              <h3 className="text-base font-bold leading-snug">
                Shielded ETH, USDC & $MRDN Balances on Ink
              </h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                Phase 2 upgrades MERIDIAN Wallet with a ZK Privacy Pool & gas relayer so you can shield balances, send privately, and swap without exposing your public address.
              </p>
              <div className="space-y-1.5 text-[11px] text-slate-400 font-mono">
                <div>• Shield / Unshield ETH & ERC-20 via ZK Proofs</div>
                <div>• Relayer-backed private transfers (zero linkability)</div>
                <div>• Private Ink V3/V4 swaps from shielded balance</div>
              </div>
            </div>
          </div>
        )}

        {tab === "activity" && (
          <div className="space-y-2.5">
            <h2 className="text-sm font-bold">Recent Activity</h2>
            {status.activities.length === 0 ? (
              <div className="rounded-2xl bg-[#0B0E14] border border-white/10 p-8 text-center text-xs text-slate-400">
                No transactions yet.
              </div>
            ) : (
              status.activities.map((a) => (
                <div
                  key={a.id}
                  className="rounded-xl bg-[#0B0E14] border border-white/10 p-3 flex items-center justify-between"
                >
                  <div>
                    <div className="text-xs font-semibold">{a.title}</div>
                    <div className="text-[11px] text-slate-400">{a.subtitle}</div>
                  </div>
                  {a.hash && (
                    <a
                      href={`${getNetwork(a.chainId).explorerUrl}/tx/${a.hash}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-emerald-400 hover:text-emerald-300"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {tab === "settings" && (
          <div className="space-y-3">
            <h2 className="text-sm font-bold">Security & Connected Sites</h2>

            <div className="rounded-2xl bg-[#0B0E14] border border-white/10 p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">Recovery Phrase</span>
                <button
                  onClick={async () => {
                    if (revealedMnemonic) {
                      setRevealedMnemonic(null);
                    } else {
                      const v = await getDecryptedVault();
                      setRevealedMnemonic(v.mnemonic || "Imported via private key (no phrase)");
                    }
                  }}
                  className="text-[11px] font-mono text-emerald-400 flex items-center gap-1"
                >
                  {revealedMnemonic ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                  {revealedMnemonic ? "Hide" : "Reveal"}
                </button>
              </div>
              {revealedMnemonic && (
                <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/20 font-mono text-[11px] text-rose-200 break-words">
                  {revealedMnemonic}
                </div>
              )}
            </div>

            <div className="rounded-2xl bg-[#0B0E14] border border-white/10 p-3.5 space-y-2">
              <div className="text-xs font-semibold">
                Connected dApps ({status.connectedOrigins.length})
              </div>
              {status.connectedOrigins.length === 0 ? (
                <p className="text-[11px] text-slate-400">No sites connected yet.</p>
              ) : (
                status.connectedOrigins.map((o) => (
                  <div key={o} className="flex items-center justify-between text-xs bg-white/[0.03] px-2.5 py-2 rounded-lg">
                    <span className="font-mono text-[11px] truncate">{o}</span>
                    <button
                      onClick={async () => {
                        await disconnectOrigin(o);
                        await refreshStatus();
                      }}
                      className="text-rose-400 hover:text-rose-300"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </main>

      {/* Bottom Navigation */}
      <nav className="px-3 py-2 border-t border-white/10 bg-[#0B0E14] grid grid-cols-4 gap-1">
        {[
          { id: "home" as TabView, label: "Wallet", icon: Wallet },
          { id: "swap" as TabView, label: "Swap", icon: ArrowLeftRight },
          { id: "activity" as TabView, label: "Activity", icon: Clock },
          { id: "settings" as TabView, label: "Settings", icon: Settings },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => {
                setTxMsg(null);
                setTab(item.id);
              }}
              className={`flex flex-col items-center gap-0.5 py-1.5 rounded-xl transition ${
                active ? "bg-emerald-500/15 text-emerald-400" : "text-slate-400 hover:text-white"
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="text-[10px] font-medium">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
