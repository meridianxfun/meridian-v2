import React, { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import {
  Shield,
  Check,
  Copy,
  ExternalLink,
  Search,
  Sparkles,
  Clock,
  Layers,
  Lock,
  ArrowRight,
} from "lucide-react";
import { useWallet } from "../context/WalletContext";
import { useLaunchpadData } from "../hooks/useLaunchpadData";
import { TokenAvatar, formatUsd } from "../components/Brand";
import { InkAddress } from "../components/InkAddress";
import { INK_UNISWAP_V4 } from "../config/v4";
import { StealthScannerPanel } from "../components/StealthScannerPanel";

type SocialFilter = "all" | "x" | "kick" | "twitch" | "github";

const PLATFORM_LABELS: Record<Exclude<SocialFilter, "all">, { label: string; url: (h: string) => string; badge: string }> = {
  x: { label: "X", url: (h) => `https://x.com/${h}`, badge: "bg-[#0B0D12] text-white" },
  kick: { label: "Kick", url: (h) => `https://kick.com/${h}`, badge: "bg-[#53FC18] text-[#0B0D12]" },
  twitch: { label: "Twitch", url: (h) => `https://twitch.tv/${h}`, badge: "bg-[#9146FF] text-white" },
  github: { label: "GitHub", url: (h) => `https://github.com/${h}`, badge: "bg-[#181717] text-white" },
};

export function SocialClaimsPage() {
  const { address, isConnected, walletClient, setShowConnectModal } = useWallet();
  const { tokens } = useLaunchpadData();

  const location = useLocation();
  const [tab, setTab] = useState<"claims" | "v4">(
    location.pathname.startsWith("/v4") ? "v4" : "claims"
  );
  const [filter, setFilter] = useState<SocialFilter>("all");
  const [query, setQuery] = useState("");

  // Interactive V4 Anti-Snipe Dynamic Fee Simulator state
  const [simElapsed, setSimElapsed] = useState(12);
  const [simBaseFeePct, setSimBaseFeePct] = useState(1);
  const [stealthPreview, setStealthPreview] = useState<string | null>(null);

  const simLiveFeePct = useMemo(() => {
    const maxFee = 25;
    if (simElapsed >= 60) return simBaseFeePct;
    return Number((maxFee - ((maxFee - simBaseFeePct) * simElapsed) / 60).toFixed(2));
  }, [simElapsed, simBaseFeePct]);

  const generateStealthPreview = () => {
    const bytes = new Uint8Array(66);
    crypto.getRandomValues(bytes);
    bytes[0] = 0x02;
    bytes[33] = 0x03;
    const hex = Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    setStealthPreview(`st:ink:0x${hex}`);
  };

  // Creator Verification & Wallet Binding Proof + OAuth Callback State
  const [searchParams] = useSearchParams();
  const [claimPlatform, setClaimPlatform] = useState<Exclude<SocialFilter, "all">>("x");
  const [claimHandle, setClaimHandle] = useState("");
  const [oauthClaimToken, setOauthClaimToken] = useState<string | null>(null);
  const [oauthStatusNote, setOauthStatusNote] = useState<string | null>(null);
  const [signing, setSigning] = useState(false);
  const [signedProof, setSignedProof] = useState<string | null>(null);
  const [bindingStatus, setBindingStatus] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [signError, setSignError] = useState<string | null>(null);

  useEffect(() => {
    const verified = searchParams.get("verified");
    const plat = (searchParams.get("platform") || "").toLowerCase();
    const h = searchParams.get("handle") || "";
    const tok = searchParams.get("claimToken") || "";
    const err = searchParams.get("oauthError");

    if (err) {
      setSignError(`OAuth verification failed: ${err}`);
    } else if (verified === "1" && (plat === "x" || plat === "kick" || plat === "twitch" || plat === "github") && h) {
      setClaimPlatform(plat);
      setClaimHandle(`@${h}`);
      if (tok) setOauthClaimToken(tok);
      setOauthStatusNote(`${PLATFORM_LABELS[plat].label} account @${h} verified via OAuth. Sign with your wallet below to complete binding.`);
    }
  }, [searchParams]);

  const socialTokens = useMemo(() => {
    const out: Array<{
      token: (typeof tokens)[number];
      platform: Exclude<SocialFilter, "all">;
      handle: string;
    }> = [];

    for (const tk of tokens) {
      if (!tk.socials) continue;
      try {
        const parsed = JSON.parse(tk.socials) as {
          feeSocialPlatform?: string;
          feeSocialHandle?: string;
        };
        const plat = (parsed.feeSocialPlatform || "").toLowerCase();
        const handle = (parsed.feeSocialHandle || "").replace(/^@+/, "").trim();
        if ((plat === "x" || plat === "kick" || plat === "twitch" || plat === "github") && handle) {
          out.push({ token: tk, platform: plat, handle });
        }
      } catch {}
    }

    const q = query.trim().toLowerCase().replace(/^@+/, "");
    return out.filter((item) => {
      if (filter !== "all" && item.platform !== filter) return false;
      if (!q) return true;
      return (
        item.handle.toLowerCase().includes(q) ||
        item.token.symbol.toLowerCase().includes(q) ||
        item.token.name.toLowerCase().includes(q)
      );
    });
  }, [tokens, filter, query]);

  const handleSignClaimProof = async (e: React.FormEvent) => {
    e.preventDefault();
    setSignError(null);
    setSignedProof(null);

    if (!isConnected || !address || !walletClient) {
      setShowConnectModal(true);
      return;
    }

    const clean = claimHandle.trim().replace(/^@+/, "");
    if (!clean || !/^[a-zA-Z0-9_.-]{1,39}$/.test(clean)) {
      setSignError("Enter a valid username (letters, numbers, _, -, .).");
      return;
    }

    setSigning(true);
    try {
      const msg = [
        "MERIDIAN Social Fee Claim Verification",
        `Platform: ${PLATFORM_LABELS[claimPlatform].label}`,
        `Handle: @${clean}`,
        `Payout Wallet: ${address}`,
        `Chain: Ink Mainnet (57073)`,
        `Timestamp: ${new Date().toISOString()}`,
      ].join("\n");

      const sig = await walletClient.signMessage({ account: address, message: msg });
      setSignedProof(`${msg}\nSignature: ${sig}`);

      // Submit EIP-191 proof (+ OAuth claimToken if verified) to Cloudflare Pages Function
      try {
        const res = await fetch("/api/social-claims/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            platform: claimPlatform,
            handle: clean,
            wallet: address,
            message: msg,
            signature: sig,
            claimToken: oauthClaimToken || undefined,
          }),
        });
        if (res.ok) {
          const json = (await res.json()) as { claim?: { status?: string } };
          setBindingStatus(
            json.claim?.status === "oauth_verified"
              ? "OAuth + EIP-191 wallet binding verified & saved."
              : "EIP-191 wallet signature verified & queued for social verification."
          );
        }
      } catch {
        // Local static preview fallback: signedProof remains copyable
      }
    } catch (err: unknown) {
      setSignError(err instanceof Error ? err.message : "Signature cancelled.");
    } finally {
      setSigning(false);
    }
  };

  const copyProof = () => {
    if (!signedProof) return;
    navigator.clipboard.writeText(signedProof);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-8 pb-16 space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E5E7EB] pb-6">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 px-2.5 py-1 bg-[#0B0D12] text-white text-[10px] font-mono uppercase tracking-[0.16em]">
            <span className="w-1.5 h-1.5 rounded-full bg-[#10B981] animate-pulse" />
            MERIDIAN · Social Claims &amp; V4 Engine
          </div>
          <h1 className="font-serif text-4xl sm:text-5xl tracking-tight text-[#0B0D12] leading-none">
            Social Claims <em className="italic text-[#059669]">&amp; V4</em>.
          </h1>
          <p className="text-sm text-[#525B6C] max-w-2xl">
            Verify your X, Kick, Twitch, or GitHub handle to bind your payout wallet for creator trading fees — and track MERIDIAN&apos;s Uniswap V4 hook &amp; privacy architecture on Ink Mainnet.
          </p>
        </div>

        {/* Section Switcher */}
        <div className="inline-flex border border-[#E5E7EB] bg-white p-1 self-start sm:self-end shrink-0">
          <button
            type="button"
            onClick={() => setTab("claims")}
            className={`px-3.5 py-2 text-xs font-mono font-semibold uppercase tracking-[0.1em] transition ${
              tab === "claims" ? "bg-[#0B0D12] text-white" : "text-[#525B6C] hover:text-[#0B0D12]"
            }`}
          >
            Social Claims
          </button>
          <button
            type="button"
            onClick={() => setTab("v4")}
            className={`px-3.5 py-2 text-xs font-mono font-semibold uppercase tracking-[0.1em] transition ${
              tab === "v4" ? "bg-[#0B0D12] text-white" : "text-[#525B6C] hover:text-[#0B0D12]"
            }`}
          >
            V4 &amp; Privacy
          </button>
        </div>
      </div>

      {tab === "claims" ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Verify & Bind Wallet */}
          <form onSubmit={handleSignClaimProof} className="lg:col-span-5 banknote-card p-6 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E5E7EB]">
              <div>
                <h2 className="font-serif text-2xl text-[#0B0D12]">Bind Payout Wallet</h2>
                <p className="text-xs text-[#525B6C] mt-0.5">
                  Sign a gasless message to claim creator fees within the 72h window.
                </p>
              </div>
              <Shield className="w-5 h-5 text-[#059669] shrink-0" />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {(["x", "kick", "twitch", "github"] as const).map((plat) => (
                <button
                  key={plat}
                  type="button"
                  onClick={() => setClaimPlatform(plat)}
                  className={`h-9 text-xs font-semibold border transition ${
                    claimPlatform === plat
                      ? "bg-[#0B0D12] text-white border-[#0B0D12]"
                      : "bg-white text-[#374151] border-[#E5E7EB] hover:border-[#0B0D12]/40"
                  }`}
                >
                  {PLATFORM_LABELS[plat].label}
                </button>
              ))}
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0B0D12] mb-1.5">
                {PLATFORM_LABELS[claimPlatform].label} username
              </label>
              <input
                type="text"
                value={claimHandle}
                onChange={(e) => setClaimHandle(e.target.value.replace(/\s+/g, ""))}
                placeholder="@username"
                className="w-full h-10 px-3.5 bg-white border border-[#E5E7EB] text-sm font-mono text-[#0B0D12] focus:outline-none focus:border-[#0B0D12]"
              />
            </div>

            <div className="p-3 bg-[#FAFAFB] border border-[#E5E7EB] text-[11px] text-[#525B6C] space-y-1">
              <div className="flex items-center justify-between font-mono">
                <span>Payout wallet</span>
                <span className="text-[#0B0D12] font-semibold">
                  {isConnected && address ? <InkAddress address={address} showAvatar avatarSize={16} /> : "Not connected"}
                </span>
              </div>
              <div className="flex items-center justify-between font-mono">
                <span>Escrow contract</span>
                <span className="text-[#0B0D12]">0xDbd2…f171</span>
              </div>
            </div>

            {oauthStatusNote && (
              <div className="p-3 bg-[#F0FDF7] border border-[#059669]/40 text-xs text-[#059669] font-medium">
                {oauthStatusNote}
              </div>
            )}

            {signError && (
              <div className="p-3 bg-red-50 border border-red-200 text-xs text-red-700">{signError}</div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <a
                href={`/api/social-claims/start?platform=${claimPlatform}${address ? `&wallet=${address}` : ""}`}
                className="h-11 px-3 border border-[#0B0D12] bg-white hover:bg-[#FAFAFB] text-[#0B0D12] text-[11px] font-mono uppercase tracking-[0.1em] font-semibold inline-flex items-center justify-center gap-1.5 transition"
              >
                Verify {PLATFORM_LABELS[claimPlatform].label} OAuth ↗
              </a>
              <button
                type="submit"
                disabled={signing}
                className="banknote-btn-primary h-11 px-3 text-[11px] font-mono uppercase tracking-[0.1em] font-semibold"
              >
                {isConnected
                  ? signing
                    ? "Signing..."
                    : "Sign Wallet Proof"
                  : "Connect Wallet"}
              </button>
            </div>

            {bindingStatus && (
              <div className="p-2.5 bg-[#F0FDF7] border border-[#059669]/40 text-[11px] font-mono text-[#059669]">
                {bindingStatus}
              </div>
            )}

            {signedProof && (
              <div className="p-3.5 bg-[#F0FDF7] border border-[#059669]/40 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#059669] inline-flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5" /> Signed Proof Ready
                  </span>
                  <button
                    type="button"
                    onClick={copyProof}
                    className="inline-flex items-center gap-1 text-[11px] font-mono text-[#0B0D12] hover:text-[#059669]"
                  >
                    <Copy className="w-3 h-3" /> {copied ? "Copied" : "Copy"}
                  </button>
                </div>
                <pre className="text-[10px] font-mono text-[#374151] whitespace-pre-wrap break-all bg-white p-2.5 border border-[#E5E7EB]">
                  {signedProof}
                </pre>
                <p className="text-[11px] text-[#525B6C]">
                  Post or DM this signed proof from your verified {PLATFORM_LABELS[claimPlatform].label} account to{" "}
                  <a
                    href="https://x.com/Meridianfun"
                    target="_blank"
                    rel="noreferrer"
                    className="text-[#059669] font-semibold hover:underline"
                  >
                    @Meridianfun
                  </a>{" "}
                  to release escrowed creator fees immediately.
                </p>
              </div>
            )}
          </form>

          {/* Right: Live Directory of Social-Routed Tokens */}
          <div className="lg:col-span-7 banknote-card p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#E5E7EB]">
              <div>
                <h2 className="font-serif text-2xl text-[#0B0D12]">Social-Routed Launches</h2>
                <p className="text-xs text-[#525B6C] mt-0.5">
                  On-chain Ink Mainnet launches routing 60% creator fees to social handles.
                </p>
              </div>
              <Link
                to="/create"
                className="inline-flex items-center gap-1.5 text-xs font-mono font-semibold text-[#059669] hover:underline shrink-0"
              >
                Launch with Social Fee <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search @handle or token..."
                  className="w-full h-9 pl-9 pr-3 bg-white border border-[#E5E7EB] text-xs font-mono text-[#0B0D12] focus:outline-none focus:border-[#0B0D12]"
                />
              </div>
              <div className="flex items-center gap-1">
                {(["all", "x", "kick", "twitch", "github"] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setFilter(f)}
                    className={`h-9 px-2.5 text-[11px] font-mono uppercase border transition ${
                      filter === f
                        ? "bg-[#0B0D12] text-white border-[#0B0D12]"
                        : "bg-white text-[#525B6C] border-[#E5E7EB] hover:text-[#0B0D12]"
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>

            {socialTokens.length === 0 ? (
              <div className="p-8 border border-dashed border-[#E5E7EB] bg-[#FAFAFB] text-center space-y-2.5">
                <Clock className="w-6 h-6 text-[#64748B] mx-auto" />
                <div className="text-sm font-semibold text-[#0B0D12]">No social-routed launches match yet</div>
                <p className="text-xs text-[#525B6C] max-w-md mx-auto">
                  Launch a token in{" "}
                  <Link to="/create" className="text-[#059669] font-semibold hover:underline">
                    Launch Studio
                  </Link>{" "}
                  and select <strong>Social Account (X · Kick · Twitch · GitHub)</strong> under Fees &amp; Split — it will appear here automatically from block one.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#E5E7EB] border border-[#E5E7EB]">
                {socialTokens.map(({ token, platform, handle }) => (
                  <div key={token.address} className="p-3.5 flex items-center justify-between gap-3 bg-white hover:bg-[#FAFAFB] transition">
                    <div className="flex items-center gap-3 min-w-0">
                      <TokenAvatar symbol={token.symbol} imageURI={token.imageURI} size="sm" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <Link
                            to={`/tokens/${token.address}`}
                            className="text-sm font-semibold text-[#0B0D12] hover:text-[#059669] truncate"
                          >
                            {token.name}
                          </Link>
                          <span className="text-[11px] font-mono text-[#64748B]">${token.symbol}</span>
                        </div>
                        <div className="flex items-center gap-2 mt-0.5">
                          <span className={`text-[10px] font-mono px-1.5 py-0.5 font-semibold ${PLATFORM_LABELS[platform].badge}`}>
                            {PLATFORM_LABELS[platform].label}
                          </span>
                          <a
                            href={PLATFORM_LABELS[platform].url(handle)}
                            target="_blank"
                            rel="noreferrer"
                            className="text-xs font-mono text-[#059669] hover:underline inline-flex items-center gap-1"
                          >
                            @{handle} <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xs font-mono font-semibold text-[#0B0D12]">{formatUsd(token.fdvUsd)}</div>
                      <button
                        type="button"
                        onClick={() => {
                          setClaimPlatform(platform);
                          setClaimHandle(`@${handle}`);
                        }}
                        className="text-[11px] font-mono text-[#059669] hover:underline mt-0.5"
                      >
                        Claim →
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* V4 & Privacy Architecture Tab */
        <div className="space-y-6">
          {/* Status Banner — Explicitly Distinguishing Live V4 vs V4 Pre-Mainnet */}
          <div className="banknote-card p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.14em] text-[#059669] font-semibold">
                <Layers className="w-3.5 h-3.5" /> MERIDIAN V4 Architecture · Ink Mainnet (57073)
              </div>
              <h2 className="font-serif text-3xl text-[#0B0D12]">
                Uniswap V4 Hooks &amp; Stealth Registry
              </h2>
              <p className="text-xs sm:text-sm text-[#525B6C] max-w-2xl">
                Production launches and swaps execute live on <strong>MERIDIAN V4 (Uniswap V4)</strong> on Ink Mainnet (57073), verified on Sourcify with exact bytecode match across Hook, Factory, CREATE2 Deployer, and Stealth Registry.
              </p>
            </div>
            <Link
              to="/pools"
              className="banknote-btn-primary px-5 py-3 text-xs font-mono uppercase tracking-[0.14em] font-semibold inline-flex items-center gap-2 shrink-0 self-start md:self-center"
            >
              Live V4 Pools <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {/* Official Ink Uniswap V4 Contracts */}
          <div className="banknote-card p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#E5E7EB]">
              <h3 className="font-serif text-2xl text-[#0B0D12]">Official Uniswap V4 Deployments on Ink</h3>
              <span className="text-[10px] font-mono uppercase tracking-[0.14em] px-2 py-1 bg-[#F0FDF7] text-[#059669] border border-[#059669]/30">
                Chain ID 57073
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {INK_UNISWAP_V4.contracts.map((c) => (
                <div key={c.address} className="p-4 border border-[#E5E7EB] bg-[#FAFAFB] space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[#0B0D12]">{c.name}</span>
                    <span className="text-[10px] font-mono text-[#059669]">{c.status}</span>
                  </div>
                  <p className="text-xs text-[#525B6C]">{c.role}</p>
                  <a
                    href={`${INK_UNISWAP_V4.explorerBase}/${c.address}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-mono text-[#0B0D12] hover:text-[#059669] break-all pt-1"
                  >
                    {c.address} <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                </div>
              ))}
            </div>
          </div>

          {/* MERIDIAN V4 Modules & Stealth Registry */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {INK_UNISWAP_V4.meridianV4Modules.map((mod, idx) => (
              <div key={mod.name} className="banknote-card p-5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="w-7 h-7 bg-[#0B0D12] text-white inline-flex items-center justify-center shrink-0">
                    {idx === 2 ? <Lock className="w-3.5 h-3.5 text-[#10B981]" /> : <Sparkles className="w-3.5 h-3.5 text-[#10B981]" />}
                  </span>
                  <span className="text-[10px] font-mono text-[#059669]">{mod.status}</span>
                </div>
                <div className="text-sm font-mono font-bold text-[#0B0D12]">{mod.name}</div>
                <p className="text-xs text-[#525B6C] leading-relaxed">{mod.summary}</p>
                <a
                  href={`${INK_UNISWAP_V4.explorerBase}/${mod.address}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-mono text-[#0B0D12] hover:text-[#059669] break-all pt-1"
                >
                  {mod.address} <ExternalLink className="w-3 h-3 shrink-0" />
                </a>
              </div>
            ))}
          </div>

          {/* Interactive V4 Anti-Snipe Dynamic Fee Simulator & Stealth Meta-Address Preview */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="banknote-card p-6 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-[#E5E7EB]">
                <div>
                  <h3 className="font-serif text-2xl text-[#0B0D12]">V4 Anti-Snipe Fee Simulator</h3>
                  <p className="text-xs text-[#525B6C] mt-0.5">
                    Live curve of <span className="font-mono">MeridianV4Hook.getCurrentFee()</span> via <span className="font-mono">OVERRIDE_FEE_FLAG</span>.
                  </p>
                </div>
                <span className="px-2.5 py-1 bg-[#0B0D12] text-[#10B981] font-mono text-sm font-bold">
                  {simLiveFeePct.toFixed(2)}%
                </span>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-mono text-[#525B6C]">
                  <span>Seconds since launch (0s → 60s)</span>
                  <span className="font-semibold text-[#0B0D12]">t = {simElapsed}s</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={60}
                  value={simElapsed}
                  onChange={(e) => setSimElapsed(Number(e.target.value))}
                  className="w-full accent-[#059669]"
                />
                <div className="flex items-center justify-between text-[10px] font-mono text-[#64748B]">
                  <span>0s (25.00% sniper tax)</span>
                  <span>30s</span>
                  <span>60s ({simBaseFeePct}.00% base)</span>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="text-xs font-mono text-[#525B6C]">Base fee tier:</span>
                <div className="flex items-center gap-1.5">
                  {[1, 2, 3, 5].map((tier) => (
                    <button
                      key={tier}
                      type="button"
                      onClick={() => setSimBaseFeePct(tier)}
                      className={`px-2.5 py-1 text-xs font-mono border transition ${
                        simBaseFeePct === tier
                          ? "bg-[#0B0D12] text-white border-[#0B0D12]"
                          : "bg-white text-[#374151] border-[#E5E7EB]"
                      }`}
                    >
                      {tier}%
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-[#E5E7EB] text-xs font-mono">
                <div className="p-2.5 bg-[#FAFAFB] border border-[#E5E7EB]">
                  <div className="text-[10px] text-[#64748B] uppercase">Creator Share (60%)</div>
                  <div className="text-sm font-bold text-[#059669] mt-0.5">
                    {(simLiveFeePct * 0.6).toFixed(2)}%
                  </div>
                </div>
                <div className="p-2.5 bg-[#FAFAFB] border border-[#E5E7EB]">
                  <div className="text-[10px] text-[#64748B] uppercase">Protocol / Burn (40%)</div>
                  <div className="text-sm font-bold text-[#0B0D12] mt-0.5">
                    {(simLiveFeePct * 0.4).toFixed(2)}%
                  </div>
                </div>
              </div>
            </div>

            <div className="banknote-card p-6 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-[#E5E7EB]">
                <div>
                  <h3 className="font-serif text-2xl text-[#0B0D12]">Stealth Meta-Address Preview</h3>
                  <p className="text-xs text-[#525B6C] mt-0.5">
                    EIP-5564 / EIP-6538 format for <span className="font-mono">MeridianStealthRegistry</span> (pre-mainnet audit).
                  </p>
                </div>
                <Lock className="w-5 h-5 text-[#059669] shrink-0" />
              </div>

              <p className="text-xs text-[#525B6C] leading-relaxed">
                Generate a local 66-byte compressed <span className="font-mono text-[#0B0D12]">spending + viewing</span> stealth meta-address preview to inspect how creators will receive private fee payouts without exposing their main wallet on-chain.
              </p>

              <button
                type="button"
                onClick={generateStealthPreview}
                className="w-full banknote-btn-primary h-10 text-xs font-mono uppercase tracking-[0.14em] font-semibold"
              >
                Generate Local Stealth Meta-Address Preview
              </button>

              {stealthPreview ? (
                <div className="p-3 bg-[#F0FDF7] border border-[#059669]/40 space-y-1.5">
                  <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-[#059669] font-semibold">
                    Scheme 1 (secp256k1 · 66 bytes · Preview Only)
                  </div>
                  <div className="text-[11px] font-mono text-[#0B0D12] break-all bg-white p-2.5 border border-[#E5E7EB]">
                    {stealthPreview}
                  </div>
                </div>
              ) : (
                <div className="p-3 bg-[#FAFAFB] border border-dashed border-[#E5E7EB] text-[11px] font-mono text-[#64748B]">
                  Format: st:ink:0x&lt;33B spendingPubKey&gt;&lt;33B viewingPubKey&gt;
                </div>
              )}
            </div>
          </div>

          {/* Live On-Chain Stealth Announcement Scanner, Registry & Private ETH Payout */}
          <StealthScannerPanel />
        </div>
      )}
    </div>
  );
}
