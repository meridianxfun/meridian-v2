import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { formatEther, formatUnits, isAddress, parseEther, parseUnits, type Address } from "viem";
import {
  Copy,
  Check,
  ExternalLink,
  Plus,
  RefreshCw,
  Loader2,
  Wallet,
  Flame,
  Layers,
  Coins,
  Sparkles,
  ArrowUpRight,
  Pencil,
  Upload,
  X,
  Send,
  KeyRound,
  Share2,
  Download,
  Droplets,
  Trophy,
  Eye,
  EyeOff,
} from "lucide-react";
import { useWallet } from "../context/WalletContext";
import { useLaunchpadData, useDeployment, type TokenItem, type VaultItem } from "../hooks/useLaunchpadData";
import { ANCHOR_TOKEN_ABI, DEEP_FACTORY_ABI, MERIDIAN_STAKING_ABI, WETH_ABI } from "../config/abis";
import { getChainById, getExplorerUrl } from "../config/chains";
import { getPairTicker, getAnchorDecimals } from "../config/stocks";
import { StockBadge, TokenAvatar, formatUsd, formatCompact, shortAddr } from "../components/Brand";
import { useInkName } from "../hooks/useInkName";
import { GENESIS_PASS_ABI, GENESIS_PASS_ADDRESS } from "./MintPage";
import { PortfolioOverviewPanel } from "../components/PortfolioOverviewPanel";

type ProfileTab = "defi" | "holdings" | "created" | "vaults" | "assets" | "send";

interface LpPosSummary {
  tokenId: bigint;
  symbol0: string;
  symbol1: string;
  fee: number;
  isFull: boolean;
  tickLower: number;
  tickUpper: number;
  liquidity: bigint;
}

const STAKING_ADDR = "0xc2842f9e1a65c846cdb362d55fdb2e65a100577a" as Address;
const MRDN_ADDR = "0xe7d95AF2A587407fCEfc732c8755c3A693bf37E6" as Address;
const POSITION_MANAGER = "0xC0836E5B058BBE22ae2266e1AC488A1A0fD8DCE8" as Address;

const NFPM_READ_ABI = [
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
] as const;

interface TokenHolding {
  token: TokenItem;
  balance: number;
  valueUsd: number;
}

interface VaultHolding {
  vault: VaultItem;
  shares: number;
  valueUsd: number;
}

interface AnchorBalance {
  symbol: string;
  ticker: string;
  name: string;
  address?: Address;
  balance: number;
  valueUsd: number;
  isNative?: boolean;
  isWeth?: boolean;
}

const WETH_ADDR = "0x4200000000000000000000000000000000000006";

interface UserProfile {
  name: string;
  handle: string;
  bio: string;
  avatarUrl: string;
}

const PROFILE_STORAGE_PREFIX = "meridian_user_profile_v1_";

function renderAvatarDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Failed to read file"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Invalid image"));
      img.onload = () => {
        const size = 512;
        const minDim = Math.min(img.width, img.height);
        const sx = (img.width - minDim) / 2;
        const sy = (img.height - minDim) / 2;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        if (!ctx) return reject(new Error("Canvas unavailable"));
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(img, sx, sy, minDim, minDim, 0, 0, size, size);
        const webp = canvas.toDataURL("image/webp", 0.9);
        if (webp.startsWith("data:image/webp") && webp.length < 320_000) return resolve(webp);
        resolve(canvas.toDataURL("image/jpeg", 0.88));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function ProfilePage() {
  const {
    address,
    isConnected,
    walletClient,
    publicClient,
    selectedChainId,
    chainId,
    switchChain,
    setShowConnectModal,
    hasEmbeddedWallet,
    exportWallet,
  } = useWallet();
  const [searchParams, setSearchParams] = useSearchParams();
  const { tokens, vaults, anchors, loading, refresh } = useLaunchpadData();
  const { deployment } = useDeployment();
  const { name: inkName, avatar: inkAvatar } = useInkName(address);
  const [genesisPassCount, setGenesisPassCount] = useState(0);

  useEffect(() => {
    if (!address || !publicClient) {
      setGenesisPassCount(0);
      return;
    }
    let cancelled = false;
    publicClient
      .readContract({
        address: GENESIS_PASS_ADDRESS,
        abi: GENESIS_PASS_ABI,
        functionName: "balanceOf",
        args: [address],
      })
      .then((b) => {
        if (!cancelled) setGenesisPassCount(Number(b));
      })
      .catch(() => {
        if (!cancelled) setGenesisPassCount(0);
      });
    return () => {
      cancelled = true;
    };
  }, [address, publicClient]);
  const activeChain = getChainById(selectedChainId);

  const initialTab = (searchParams.get("tab") as ProfileTab) || "defi";
  const [tab, setTab] = useState<ProfileTab>(
    ["defi", "created", "holdings", "vaults", "assets", "send"].includes(initialTab) ? initialTab : "defi"
  );
  useEffect(() => {
    const q = searchParams.get("tab") as ProfileTab | null;
    if (q && ["defi", "created", "holdings", "vaults", "assets", "send"].includes(q)) {
      setTab(q);
    }
  }, [searchParams]);

  // Send Token state
  const [sendAssetKey, setSendAssetKey] = useState<string>("ETH_NATIVE");
  const [customTokenAddr, setCustomTokenAddr] = useState<string>("");
  const [customMeta, setCustomMeta] = useState<{ symbol: string; decimals: number; balance: number } | null>(null);
  const [sendTo, setSendTo] = useState<string>("");
  const [sendAmount, setSendAmount] = useState<string>("");
  const [sending, setSending] = useState(false);
  const [sendTxHash, setSendTxHash] = useState<string | null>(null);
  const [sendErr, setSendErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [loadingBalances, setLoadingBalances] = useState(false);
  const [nativeEth, setNativeEth] = useState<number>(0);
  const [wethBalWei, setWethBalWei] = useState<bigint>(0n);
  const [tokenHoldings, setTokenHoldings] = useState<TokenHolding[]>([]);
  const [vaultHoldings, setVaultHoldings] = useState<VaultHolding[]>([]);
  const [anchorBalances, setAnchorBalances] = useState<AnchorBalance[]>([]);
  const [stakedMrdn, setStakedMrdn] = useState<number>(0);
  const [pendingWeth, setPendingWeth] = useState<number>(0);
  const [pendingMrdn, setPendingMrdn] = useState<number>(0);
  const [lpPositions, setLpPositions] = useState<LpPosSummary[]>([]);
  const [showShareCard, setShowShareCard] = useState(false);
  const [hideUsdOnCard, setHideUsdOnCard] = useState(false);
  const [busyAddr, setBusyAddr] = useState<string | null>(null);
  const [unwrapping, setUnwrapping] = useState(false);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [actionErr, setActionErr] = useState<string | null>(null);

  const [profile, setProfile] = useState<UserProfile>({ name: "", handle: "", bio: "", avatarUrl: "" });
  const [showEditProfile, setShowEditProfile] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [draftHandle, setDraftHandle] = useState("");
  const [draftBio, setDraftBio] = useState("");
  const [draftAvatar, setDraftAvatar] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  useEffect(() => {
    if (!address) {
      setProfile({ name: "", handle: "", bio: "", avatarUrl: "" });
      return;
    }
    const key = PROFILE_STORAGE_PREFIX + address.toLowerCase();
    try {
      const local = localStorage.getItem(key);
      if (local) {
        const parsed = JSON.parse(local) as Partial<UserProfile>;
        setProfile({
          name: parsed.name || "",
          handle: parsed.handle || "",
          bio: parsed.bio || "",
          avatarUrl: parsed.avatarUrl || "",
        });
      } else {
        setProfile({ name: "", handle: "", bio: "", avatarUrl: "" });
      }
    } catch {}

    let cancelled = false;
    fetch(`/api/profile?address=${address}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((json: { profile?: UserProfile | null } | null) => {
        if (cancelled || !json?.profile) return;
        const next: UserProfile = {
          name: json.profile.name || "",
          handle: json.profile.handle || "",
          bio: json.profile.bio || "",
          avatarUrl: json.profile.avatarUrl || "",
        };
        setProfile(next);
        try {
          localStorage.setItem(key, JSON.stringify(next));
        } catch {}
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [address]);

  const openEditModal = () => {
    setDraftName(profile.name);
    setDraftHandle(profile.handle);
    setDraftBio(profile.bio);
    setDraftAvatar(profile.avatarUrl);
    setShowEditProfile(true);
  };

  const handleAvatarUpload = async (file: File | null) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setActionErr("Profile image must be under 5 MB.");
      return;
    }
    setUploadingAvatar(true);
    try {
      const dataUrl = await renderAvatarDataUrl(file);
      const res = await fetch("/api/upload-image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dataUrl }),
      });
      if (res.ok) {
        const json = (await res.json()) as { url?: string };
        if (json.url) setDraftAvatar(json.url);
      }
    } catch {
      setActionErr("Could not upload avatar image.");
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!address) return;
    setSavingProfile(true);
    setActionErr(null);
    const next: UserProfile = {
      name: draftName.trim().slice(0, 32),
      handle: draftHandle.trim().replace(/^@+/, "").replace(/[^a-zA-Z0-9_.-]/g, "").slice(0, 20),
      bio: draftBio.trim().slice(0, 140),
      avatarUrl: draftAvatar.trim(),
    };
    const key = PROFILE_STORAGE_PREFIX + address.toLowerCase();
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {}
    setProfile(next);
    try {
      await fetch("/api/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address, ...next }),
      });
      setActionMsg("Profile updated.");
      setShowEditProfile(false);
    } catch {
      setActionMsg("Profile saved locally.");
      setShowEditProfile(false);
    } finally {
      setSavingProfile(false);
    }
  };

  const createdTokens = useMemo(() => {
    if (!address) return [];
    const lower = address.toLowerCase();
    return tokens.filter((t) => t.creator.toLowerCase() === lower);
  }, [tokens, address]);

  const fetchWalletPositions = async () => {
    if (!address) {
      setNativeEth(0);
      setWethBalWei(0n);
      setTokenHoldings([]);
      setVaultHoldings([]);
      setAnchorBalances([]);
      setStakedMrdn(0);
      setPendingWeth(0);
      setPendingMrdn(0);
      setLpPositions([]);
      return;
    }

    setLoadingBalances(true);
    try {
      const [ethWei, wethRaw, tBals, vBals, aBals, stakedRaw, pendWethRaw, pendMrdnRaw, lpCountRaw] = await Promise.all([
        publicClient.getBalance({ address }),
        publicClient
          .readContract({
            address: WETH_ADDR,
            abi: WETH_ABI,
            functionName: "balanceOf",
            args: [address],
          })
          .catch(() => 0n),
        Promise.all(
          tokens.map((t) =>
            publicClient
              .readContract({
                address: t.address,
                abi: ANCHOR_TOKEN_ABI,
                functionName: "balanceOf",
                args: [address],
              })
              .catch(() => 0n)
          )
        ),
        Promise.all(
          vaults.map((v) =>
            publicClient
              .readContract({
                address: v.address,
                abi: ANCHOR_TOKEN_ABI,
                functionName: "balanceOf",
                args: [address],
              })
              .catch(() => 0n)
          )
        ),
        Promise.all(
          anchors.slice(0, 24).map((a) =>
            publicClient
              .readContract({
                address: a.address,
                abi: ANCHOR_TOKEN_ABI,
                functionName: "balanceOf",
                args: [address],
              })
              .catch(() => 0n)
          )
        ),
        publicClient
          .readContract({
            address: STAKING_ADDR,
            abi: MERIDIAN_STAKING_ABI,
            functionName: "stakedBalance",
            args: [address],
          })
          .catch(() => 0n),
        publicClient
          .readContract({
            address: STAKING_ADDR,
            abi: MERIDIAN_STAKING_ABI,
            functionName: "pendingRewards",
            args: [address],
          })
          .catch(() => 0n),
        publicClient
          .readContract({
            address: STAKING_ADDR,
            abi: MERIDIAN_STAKING_ABI,
            functionName: "pendingMrdnRewards",
            args: [address],
          })
          .catch(() => 0n),
        publicClient
          .readContract({
            address: POSITION_MANAGER,
            abi: NFPM_READ_ABI,
            functionName: "balanceOf",
            args: [address],
          })
          .catch(() => 0n),
      ]);

      setStakedMrdn(Number(formatEther((stakedRaw as bigint) ?? 0n)));
      setPendingWeth(Number(formatEther((pendWethRaw as bigint) ?? 0n)));
      setPendingMrdn(Number(formatEther((pendMrdnRaw as bigint) ?? 0n)));

      // Read active Uniswap V4 LP NFTs (up to 15)
      const lpCount = Math.min(Number((lpCountRaw as bigint) ?? 0n), 15);
      if (lpCount > 0) {
        const symMap = new Map<string, string>();
        symMap.set(WETH_ADDR.toLowerCase(), "ETH");
        anchors.forEach((a) => {
          if (a.address.toLowerCase() !== WETH_ADDR.toLowerCase()) {
            symMap.set(a.address.toLowerCase(), a.xSymbol ?? a.symbol);
          }
        });
        tokens.forEach((t) => symMap.set(t.address.toLowerCase(), t.symbol));

        const ids = (
          await Promise.all(
            Array.from({ length: lpCount }, (_, i) =>
              publicClient
                .readContract({
                  address: POSITION_MANAGER,
                  abi: NFPM_READ_ABI,
                  functionName: "tokenOfOwnerByIndex",
                  args: [address, BigInt(i)],
                })
                .catch(() => null)
            )
          )
        ).filter((x): x is bigint => typeof x === "bigint");

        const rawPos = await Promise.all(
          ids.map((id) =>
            publicClient
              .readContract({
                address: POSITION_MANAGER,
                abi: NFPM_READ_ABI,
                functionName: "positions",
                args: [id],
              })
              .catch(() => null)
          )
        );

        const lpList: LpPosSummary[] = [];
        ids.forEach((id, i) => {
          const p = rawPos[i] as any;
          if (!p) return;
          const liq = p[7] as bigint;
          const owed0 = p[10] as bigint;
          const owed1 = p[11] as bigint;
          if (liq === 0n && owed0 === 0n && owed1 === 0n) return;
          const t0 = String(p[2]).toLowerCase();
          const t1 = String(p[3]).toLowerCase();
          const tl = Number(p[5]);
          const tu = Number(p[6]);
          lpList.push({
            tokenId: id,
            symbol0: symMap.get(t0) || shortAddr(p[2]),
            symbol1: symMap.get(t1) || shortAddr(p[3]),
            fee: Number(p[4]),
            isFull: tl <= -887200 && tu >= 887200,
            tickLower: tl,
            tickUpper: tu,
            liquidity: liq,
          });
        });
        setLpPositions(lpList.reverse());
      } else {
        setLpPositions([]);
      }

      const ethNum = Number(formatEther(ethWei));
      setNativeEth(ethNum);
      setWethBalWei(wethRaw);

      const tList: TokenHolding[] = [];
      tokens.forEach((t, i) => {
        const bal = Number(formatEther(tBals[i] ?? 0n));
        if (bal > 0) {
          tList.push({ token: t, balance: bal, valueUsd: bal * t.priceUsd });
        }
      });
      tList.sort((a, b) => b.valueUsd - a.valueUsd);
      setTokenHoldings(tList);

      const vList: VaultHolding[] = [];
      vaults.forEach((v, i) => {
        const shares = Number(formatEther(vBals[i] ?? 0n));
        if (shares > 0) {
          vList.push({ vault: v, shares, valueUsd: shares * v.navUsd });
        }
      });
      vList.sort((a, b) => b.valueUsd - a.valueUsd);
      setVaultHoldings(vList);

      const ethPrice = anchors.find((a) => a.symbol === "ETH")?.priceUsd ?? 2500;
      const aList: AnchorBalance[] = [
        {
          symbol: "ETH",
          ticker: "ETH",
          name: "Native Ink Ether",
          balance: ethNum,
          valueUsd: ethNum * ethPrice,
          isNative: true,
        },
      ];
      const wethNum = Number(formatEther(wethRaw));
      if (wethNum > 0) {
        aList.push({
          symbol: "ETH",
          ticker: "WETH",
          name: "Wrapped Ether",
          address: WETH_ADDR,
          balance: wethNum,
          valueUsd: wethNum * ethPrice,
          isWeth: true,
        });
      }
      anchors.slice(0, 24).forEach((a, i) => {
        if (a.address.toLowerCase() === WETH_ADDR) return;
        const dec = a.decimals ?? getAnchorDecimals(a.symbol);
        const bal = Number(formatUnits(aBals[i] ?? 0n, dec));
        if (bal > 0) {
          aList.push({
            symbol: a.symbol,
            ticker: a.xSymbol ?? getPairTicker(a.symbol),
            name: a.name,
            address: a.address,
            balance: bal,
            valueUsd: bal * a.priceUsd,
          });
        }
      });
      setAnchorBalances(aList);
    } finally {
      setLoadingBalances(false);
    }
  };

  useEffect(() => {
    fetchWalletPositions();
  }, [address, tokens, vaults, anchors, publicClient]);

  const handleCopy = () => {
    if (!address) return;
    navigator.clipboard.writeText(address);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleCycleFees = async (t: TokenItem) => {
    if (!walletClient || !deployment?.deepFactory) return;
    setActionErr(null);
    setActionMsg(null);
    setBusyAddr(t.address);
    try {
      if (chainId !== selectedChainId) await switchChain(selectedChainId);
      const hash = await walletClient.writeContract({
        address: deployment.deepFactory,
        abi: DEEP_FACTORY_ABI,
        functionName: "collectFees",
        args: [t.address],
        chain: walletClient.chain,
        account: walletClient.account!,
      });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      if (receipt.status === "reverted") throw new Error("Collect fees reverted on-chain.");
      setActionMsg(`Collected V4 LP fees for $${t.symbol}.`);
      await refresh();
    } catch (e: any) {
      setActionErr(e?.shortMessage || e?.message || "No fees to claim yet.");
    } finally {
      setBusyAddr(null);
    }
  };

  const handleUnwrapWeth = async () => {
    if (!walletClient || wethBalWei <= 0n) return;
    setActionErr(null);
    setActionMsg(null);
    setUnwrapping(true);
    try {
      if (chainId !== selectedChainId) await switchChain(selectedChainId);
      const hash = await walletClient.writeContract({
        address: WETH_ADDR,
        abi: WETH_ABI,
        functionName: "withdraw",
        args: [wethBalWei],
        chain: walletClient.chain,
        account: walletClient.account!,
      });
      await publicClient.waitForTransactionReceipt({ hash });
      setActionMsg(`Unwrapped ${Number(formatEther(wethBalWei)).toFixed(5)} WETH → native ETH.`);
      await fetchWalletPositions();
    } catch (e: any) {
      setActionErr(e?.shortMessage || e?.message || "Unwrap failed.");
    } finally {
      setUnwrapping(false);
    }
  };

  const mrdnToken = useMemo(
    () => tokens.find((t) => t.address.toLowerCase() === MRDN_ADDR.toLowerCase()),
    [tokens]
  );
  const ethPriceUsd = anchors.find((a) => a.symbol === "ETH")?.priceUsd ?? 2500;
  const mrdnPriceUsd = mrdnToken?.priceUsd ?? 0;
  const heldMrdn = useMemo(
    () => tokenHoldings.find((h) => h.token.address.toLowerCase() === MRDN_ADDR.toLowerCase())?.balance ?? 0,
    [tokenHoldings]
  );
  const stakedMrdnUsd = stakedMrdn * mrdnPriceUsd;
  const pendingRewardsUsd = pendingWeth * ethPriceUsd + pendingMrdn * mrdnPriceUsd;
  const s1PointsStaked = Math.round((stakedMrdn / 1000) * 3);
  const s1PointsHeld = Math.round(heldMrdn / 1000);
  const s1PointsTotal = s1PointsStaked + s1PointsHeld;

  const tokensUsd = tokenHoldings.reduce((s, h) => s + h.valueUsd, 0);
  const vaultsUsd = vaultHoldings.reduce((s, h) => s + h.valueUsd, 0);
  const anchorsUsd = anchorBalances.reduce((s, h) => s + h.valueUsd, 0);
  const totalPortfolioUsd = tokensUsd + vaultsUsd + anchorsUsd + stakedMrdnUsd + pendingRewardsUsd;

  const downloadPortfolioCardPng = () => {
    if (!address) return;
    const w = 1200;
    const h = 675;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Background — Swiss editorial dark slate
    ctx.fillStyle = "#0B0D12";
    ctx.fillRect(0, 0, w, h);

    // Subtle grid
    ctx.strokeStyle = "rgba(255,255,255,0.04)";
    ctx.lineWidth = 1;
    for (let x = 60; x < w; x += 60) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 60; y < h; y += 60) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Emerald glow accent top-right
    const grad = ctx.createRadialGradient(w - 180, 120, 20, w - 180, 120, 380);
    grad.addColorStop(0, "rgba(16,185,129,0.22)");
    grad.addColorStop(1, "rgba(16,185,129,0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Top bar: Brand + Network badge
    ctx.fillStyle = "#FFFFFF";
    ctx.font = "700 26px system-ui, -apple-system, sans-serif";
    ctx.fillText("MERIDIAN", 64, 82);
    ctx.fillStyle = "#10B981";
    ctx.beginPath();
    ctx.arc(212, 73, 5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "rgba(16,185,129,0.16)";
    ctx.beginPath();
    ctx.roundRect(w - 310, 50, 246, 42, 21);
    ctx.fill();
    ctx.fillStyle = "#34D399";
    ctx.font = "600 15px ui-monospace, SFMono-Regular, monospace";
    ctx.fillText("INK MAINNET · PORTFOLIO", w - 290, 76);

    // User identity
    const title = profile.name || inkName || shortAddr(address);
    const sub = profile.handle
      ? `@${profile.handle} · ${inkName ? `${inkName} · ` : ""}${shortAddr(address)}`
      : inkName
      ? `${inkName} · ${shortAddr(address)}`
      : shortAddr(address);
    ctx.fillStyle = "#FFFFFF";
    ctx.font = "700 44px Georgia, serif";
    ctx.fillText(title, 64, 175);
    ctx.fillStyle = "#9CA3AF";
    ctx.font = "500 18px ui-monospace, SFMono-Regular, monospace";
    ctx.fillText(sub, 64, 210);

    // Hero Net Worth or Points
    ctx.fillStyle = "#9CA3AF";
    ctx.font = "600 15px system-ui, -apple-system, sans-serif";
    ctx.fillText(hideUsdOnCard ? "SEASON 1 POINTS (3× STAKING BOOST)" : "TOTAL INK PORTFOLIO VALUE", 64, 282);
    ctx.fillStyle = "#34D399";
    ctx.font = "700 68px ui-monospace, SFMono-Regular, monospace";
    ctx.fillText(
      hideUsdOnCard ? `${s1PointsTotal.toLocaleString("en-US")} PTS` : formatUsd(totalPortfolioUsd),
      64,
      358
    );

    // 4 Stat cards at bottom
    const cards = [
      {
        label: "SEASON 1 POINTS (3×)",
        val: `${s1PointsTotal.toLocaleString("en-US")} pts`,
        sub: stakedMrdn > 0 ? "3× Staker Active" : "1× Holder",
      },
      {
        label: "$MRDN STAKED",
        val: `${formatCompact(stakedMrdn)}`,
        sub: hideUsdOnCard ? "Zero lock-up" : formatUsd(stakedMrdnUsd),
      },
      {
        label: "UNISWAP V4 LP NFTS",
        val: `${lpPositions.length}`,
        sub: "Active on Ink",
      },
      {
        label: "HOLDINGS & LAUNCHES",
        val: `${tokenHoldings.length + vaultHoldings.length} / ${createdTokens.length}`,
        sub: "Positions / Created",
      },
    ];
    const cardW = 256;
    const gap = 16;
    cards.forEach((c, idx) => {
      const cx = 64 + idx * (cardW + gap);
      const cy = 425;
      ctx.fillStyle = "rgba(255,255,255,0.05)";
      ctx.strokeStyle = "rgba(255,255,255,0.1)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(cx, cy, cardW, 145, 20);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#9CA3AF";
      ctx.font = "600 13px system-ui, -apple-system, sans-serif";
      ctx.fillText(c.label, cx + 22, cy + 38);

      ctx.fillStyle = "#FFFFFF";
      ctx.font = "700 30px ui-monospace, SFMono-Regular, monospace";
      ctx.fillText(c.val, cx + 22, cy + 88);

      ctx.fillStyle = "#34D399";
      ctx.font = "500 14px ui-monospace, SFMono-Regular, monospace";
      ctx.fillText(c.sub, cx + 22, cy + 120);
    });

    // Footer
    ctx.fillStyle = "#6B7280";
    ctx.font = "500 16px ui-monospace, SFMono-Regular, monospace";
    ctx.fillText("meridianx.fun/profile · 100% On-Chain Verified", 64, 630);
    ctx.fillStyle = "#9CA3AF";
    ctx.fillText("@Meridianfun · @inkonchain", w - 310, 630);

    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = `meridian-portfolio-${shortAddr(address).replace(/[^a-zA-Z0-9]/g, "")}.png`;
    a.click();
  };

  if (!isConnected || !address) {
    return (
      <main className="w-full max-w-4xl mx-auto px-4 sm:px-6 pt-16 pb-12">
        <div className="swiss-card rounded-3xl p-10 text-center space-y-5">
          <div className="w-14 h-14 rounded-2xl bg-[#0B0D12] text-white flex items-center justify-center mx-auto">
            <Wallet className="w-6 h-6" />
          </div>
          <div className="space-y-2">
            <h1 className="font-serif text-3xl sm:text-4xl text-[#0B0D12]">Your MERIDIAN Profile</h1>
            <p className="text-sm text-[#525866] max-w-md mx-auto">
              Connect your wallet on {activeChain.name} Mainnet to view tokens you launched, claim creator fees, and track your live on-chain holdings and MeridianX vaults.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowConnectModal(true)}
            className="swiss-btn-primary px-6 py-3 rounded-full text-sm font-semibold inline-flex items-center gap-2"
          >
            <Wallet className="w-4 h-4" />
            Connect wallet
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="w-full max-w-6xl mx-auto px-4 sm:px-6 pt-8 pb-12 space-y-6">
      {/* Profile Header Card */}
      <section className="swiss-card rounded-3xl p-6 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="flex items-center gap-4 min-w-0">
          <div className="w-16 h-16 rounded-2xl bg-[#0B0D12] flex items-center justify-center shrink-0 relative overflow-hidden ring-1 ring-black/10">
            {profile.avatarUrl ? (
              <img src={profile.avatarUrl} alt={profile.name || "Profile"} className="w-full h-full object-cover" />
            ) : (
              <svg viewBox="0 0 68 68" className="w-9 h-9" fill="none">
                <circle cx="34" cy="34" r="19" stroke="#FFFFFF" strokeWidth="3" />
                <ellipse cx="34" cy="34" rx="8.5" ry="19" stroke="#FFFFFF" strokeWidth="2.4" />
                <line x1="15" y1="34" x2="53" y2="34" stroke="#FFFFFF" strokeWidth="2.2" />
                <circle cx="34" cy="34" r="3.6" fill="#10B981" />
              </svg>
            )}
          </div>
          <div className="min-w-0 space-y-1">
            <div className="flex items-center flex-wrap gap-2">
              <h1 className="text-xl sm:text-2xl font-bold text-[#0B0D12] truncate inline-flex items-center gap-2">
                {inkAvatar && !profile.avatarUrl && (
                  <img
                    src={inkAvatar}
                    alt={inkName || address}
                    className="w-6 h-6 rounded-full object-cover border border-black/10 shrink-0"
                  />
                )}
                <span>{profile.name || inkName || shortAddr(address)}</span>
              </h1>
              {inkName && profile.name && (
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-[11px] font-mono font-semibold text-emerald-700">
                  {inkName}
                </span>
              )}
              {genesisPassCount > 0 && (
                <Link
                  to="/mint"
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#0B0D12] text-emerald-400 border border-emerald-500/35 text-[11px] font-mono font-semibold hover:bg-[#1A1F2B] transition"
                >
                  <span>◆ Genesis Pass{genesisPassCount > 1 ? ` ×${genesisPassCount}` : ""}</span>
                </Link>
              )}
              {profile.handle && (
                <span className="text-xs font-mono font-medium text-[#6B7280]">@{profile.handle}</span>
              )}
              <button
                type="button"
                onClick={openEditModal}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#0B0D12] transition"
              >
                <Pencil className="w-3 h-3" />
                {profile.name ? "Edit profile" : "Set name"}
              </button>
            </div>
            {profile.bio && (
              <p className="text-xs text-[#525866] max-w-xl leading-relaxed">{profile.bio}</p>
            )}
            <div className="flex items-center flex-wrap gap-2 pt-0.5">
              {(profile.name || inkName) && (
                <span className="font-mono text-xs font-medium text-[#6B7280]">{shortAddr(address)}</span>
              )}
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#525866] transition"
              >
                {copied ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                {copied ? "Copied" : "Copy"}
              </button>
              <a
                href={getExplorerUrl(selectedChainId, "address", address)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#525866] transition"
              >
                Explorer <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowShareCard(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-full text-xs font-semibold bg-[#0B0D12] hover:bg-[#1F2430] text-white transition"
          >
            <Share2 className="w-3.5 h-3.5 text-emerald-400" />
            Share Card
          </button>
          {hasEmbeddedWallet && (
            <button
              type="button"
              onClick={() => exportWallet().catch((e: any) => setActionErr(e?.message || "Export failed"))}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-full text-xs font-semibold bg-amber-50 border border-amber-200 hover:bg-amber-100 text-amber-800 transition"
            >
              <KeyRound className="w-3.5 h-3.5" />
              Export Wallet
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setTab("send");
              setSearchParams({ tab: "send" });
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-full text-xs font-semibold bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 text-emerald-800 transition"
          >
            <Send className="w-3.5 h-3.5" />
            Send Token
          </button>
          <button
            type="button"
            onClick={() => {
              refresh();
              fetchWalletPositions();
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-full text-xs font-semibold bg-white border border-[#E2E4EA] hover:bg-[#F3F4F6] text-[#0B0D12] transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading || loadingBalances ? "animate-spin" : ""}`} />
            Refresh
          </button>
          <Link
            to="/create"
            className="swiss-btn-primary px-4 py-2.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            Launch token
          </Link>
        </div>
      </section>

      {/* Portfolio Overview (Total Balance, Position Value/Pools/Fees/ETH, Balance Chart, PnL, Active Holdings, History, Your Pools) */}
      <PortfolioOverviewPanel
        userAddress={address}
        ethBalance={nativeEth}
        ethPriceUsd={ethPriceUsd}
        lpPositions={lpPositions}
        createdTokens={createdTokens}
        launchpadHoldingsUsd={tokensUsd + vaultsUsd}
        claimableFeesUsd={pendingRewardsUsd}
      />

      {/* Edit Profile Modal */}
      {showEditProfile && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowEditProfile(false)}
        >
          <form
            onSubmit={handleSaveProfile}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl bg-white border border-[#E2E4EA] shadow-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#0B0D12]">Edit Profile</h2>
              <button
                type="button"
                onClick={() => setShowEditProfile(false)}
                className="w-8 h-8 rounded-full bg-[#F3F4F6] hover:bg-[#E5E7EB] flex items-center justify-center text-[#525866]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-2xl bg-[#0B0D12] overflow-hidden flex items-center justify-center shrink-0 ring-1 ring-black/10">
                {draftAvatar ? (
                  <img src={draftAvatar} alt="Avatar preview" className="w-full h-full object-cover" />
                ) : (
                  <svg viewBox="0 0 68 68" className="w-9 h-9" fill="none">
                    <circle cx="34" cy="34" r="19" stroke="#FFFFFF" strokeWidth="3" />
                    <ellipse cx="34" cy="34" rx="8.5" ry="19" stroke="#FFFFFF" strokeWidth="2.4" />
                    <line x1="15" y1="34" x2="53" y2="34" stroke="#FFFFFF" strokeWidth="2.2" />
                    <circle cx="34" cy="34" r="3.6" fill="#10B981" />
                  </svg>
                )}
              </div>
              <label className="cursor-pointer inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#0B0D12] transition">
                {uploadingAvatar ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                {uploadingAvatar ? "Uploading…" : "Upload photo"}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handleAvatarUpload(e.target.files?.[0] ?? null)}
                />
              </label>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
                Display Name
              </label>
              <input
                type="text"
                maxLength={32}
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                placeholder="e.g. Meridian"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F8F9FA] border border-[#E2E4EA] text-sm text-[#0B0D12] focus:outline-none focus:border-[#0B0D12]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
                Username (optional)
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-[#6B7280]">@</span>
                <input
                  type="text"
                  maxLength={20}
                  value={draftHandle}
                  onChange={(e) => setDraftHandle(e.target.value.replace(/[^a-zA-Z0-9_.-]/g, ""))}
                  placeholder="meridianxfun"
                  className="w-full pl-8 pr-3.5 py-2.5 rounded-xl bg-[#F8F9FA] border border-[#E2E4EA] text-sm font-mono text-[#0B0D12] focus:outline-none focus:border-[#0B0D12]"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
                Bio (optional)
              </label>
              <textarea
                rows={2}
                maxLength={140}
                value={draftBio}
                onChange={(e) => setDraftBio(e.target.value)}
                placeholder="Building on Ink Mainnet"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F8F9FA] border border-[#E2E4EA] text-sm text-[#0B0D12] focus:outline-none focus:border-[#0B0D12] resize-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowEditProfile(false)}
                className="px-4 py-2 rounded-full text-xs font-semibold text-[#525866] hover:bg-[#F3F4F6] transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingProfile || uploadingAvatar}
                className="swiss-btn-primary px-5 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {savingProfile && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Save profile
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Shareable Portfolio Card Modal */}
      {showShareCard && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowShareCard(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-3xl bg-white border border-[#E2E4EA] shadow-2xl p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#0B0D12] inline-flex items-center gap-2">
                <Share2 className="w-4 h-4 text-emerald-600" />
                Share Portfolio Card
              </h2>
              <button
                type="button"
                onClick={() => setShowShareCard(false)}
                className="w-8 h-8 rounded-full bg-[#F3F4F6] hover:bg-[#E5E7EB] flex items-center justify-center text-[#525866]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Live Card Preview */}
            <div className="rounded-2xl bg-[#0B0D12] text-white p-5 space-y-4 relative overflow-hidden border border-white/10">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-bold tracking-tight text-sm">
                  MERIDIAN
                  <span className="w-2 h-2 rounded-full bg-emerald-400" />
                </div>
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 text-[10px] font-mono font-semibold">
                  INK MAINNET · PORTFOLIO
                </span>
              </div>

              <div>
                <div className="font-serif text-xl font-bold truncate">{profile.name || inkName || shortAddr(address)}</div>
                <div className="text-[11px] font-mono text-white/60">
                  {profile.handle ? `@${profile.handle} · ` : ""}
                  {inkName && profile.name ? `${inkName} · ` : ""}
                  {shortAddr(address)}
                </div>
              </div>

              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-white/60">
                  {hideUsdOnCard ? "Season 1 Points (3× Staking Boost)" : "Total Ink Portfolio Value"}
                </div>
                <div className="font-mono text-3xl font-bold text-emerald-400 tabular-nums mt-0.5">
                  {hideUsdOnCard ? `${s1PointsTotal.toLocaleString("en-US")} PTS` : formatUsd(totalPortfolioUsd)}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-white/10 text-[11px]">
                <div className="rounded-xl bg-white/5 p-2.5">
                  <div className="text-[9px] text-white/60 uppercase">S1 Points</div>
                  <div className="font-mono font-bold text-white mt-0.5 tabular-nums">
                    {s1PointsTotal.toLocaleString("en-US")}
                  </div>
                </div>
                <div className="rounded-xl bg-white/5 p-2.5">
                  <div className="text-[9px] text-white/60 uppercase">Staked $MRDN</div>
                  <div className="font-mono font-bold text-white mt-0.5 tabular-nums">
                    {formatCompact(stakedMrdn)}
                  </div>
                </div>
                <div className="rounded-xl bg-white/5 p-2.5">
                  <div className="text-[9px] text-white/60 uppercase">V4 LP NFTs</div>
                  <div className="font-mono font-bold text-white mt-0.5 tabular-nums">{lpPositions.length}</div>
                </div>
                <div className="rounded-xl bg-white/5 p-2.5">
                  <div className="text-[9px] text-white/60 uppercase">Positions</div>
                  <div className="font-mono font-bold text-white mt-0.5 tabular-nums">
                    {tokenHoldings.length + vaultHoldings.length}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setHideUsdOnCard((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full text-xs font-semibold bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#0B0D12] transition"
              >
                {hideUsdOnCard ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                {hideUsdOnCard ? "Show $ Value" : "Hide $ Value"}
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={downloadPortfolioCardPng}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold bg-white border border-[#E2E4EA] hover:border-[#0B0D12] text-[#0B0D12] transition"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download PNG
                </button>
                <a
                  href={`https://x.com/intent/tweet?text=${encodeURIComponent(
                    `Tracking my @inkonchain DeFi portfolio on @Meridianfun:\n\n• Season 1 Points (3× Boost): ${s1PointsTotal.toLocaleString("en-US")} pts\n• $MRDN Staked: ${formatCompact(stakedMrdn)}\n• Active V4 LP NFTs: ${lpPositions.length}\n\nCheck yours live at https://meridianx.fun/profile`
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                  className="swiss-btn-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold"
                >
                  Share on X <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Summary Metrics */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="swiss-card rounded-2xl p-4 sm:p-5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">Total Net Worth</div>
          <div className="font-mono text-2xl font-bold text-[#0B0D12] mt-1 tabular-nums">{formatUsd(totalPortfolioUsd)}</div>
          <div className="text-[11px] text-[#6B7280] mt-0.5 tabular-nums">{nativeEth.toFixed(5)} native ETH</div>
        </div>
        <div className="swiss-card rounded-2xl p-4 sm:p-5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280] inline-flex items-center gap-1">
            <Trophy className="w-3 h-3 text-emerald-600" />
            Season 1 Points
          </div>
          <div className="font-mono text-2xl font-bold text-emerald-600 mt-1 tabular-nums">
            {s1PointsTotal.toLocaleString("en-US")}
          </div>
          <div className="text-[11px] text-[#6B7280] mt-0.5 tabular-nums">
            3× Stake: {s1PointsStaked.toLocaleString("en-US")} · 1× Hold: {s1PointsHeld.toLocaleString("en-US")}
          </div>
        </div>
        <div className="swiss-card rounded-2xl p-4 sm:p-5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">Staked $MRDN</div>
          <div className="font-mono text-2xl font-bold text-[#0B0D12] mt-1 tabular-nums">{formatCompact(stakedMrdn)}</div>
          <div className="text-[11px] text-emerald-700 mt-0.5 tabular-nums">
            {stakedMrdn > 0 ? `${formatUsd(stakedMrdnUsd)} · +${pendingWeth.toFixed(4)} WETH` : "Earn dual WETH + $MRDN"}
          </div>
        </div>
        <div className="swiss-card rounded-2xl p-4 sm:p-5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">Active Positions</div>
          <div className="font-mono text-2xl font-bold text-[#0B0D12] mt-1 tabular-nums">
            {tokenHoldings.length + vaultHoldings.length + lpPositions.length + (stakedMrdn > 0 ? 1 : 0)}
          </div>
          <div className="text-[11px] text-[#6B7280] mt-0.5">
            {tokenHoldings.length} tokens · {lpPositions.length} LP · {createdTokens.length} launched
          </div>
        </div>
      </section>

      {/* Portfolio Allocation Bar */}
      {totalPortfolioUsd > 0 && (
        <section className="swiss-card rounded-2xl p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="font-semibold uppercase tracking-wider text-[#6B7280]">Portfolio Allocation</span>
            <div className="flex flex-wrap items-center gap-3 font-mono text-[#525866]">
              {stakedMrdnUsd > 0 && (
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  Staked {((stakedMrdnUsd / totalPortfolioUsd) * 100).toFixed(0)}%
                </span>
              )}
              {tokensUsd > 0 && (
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-[#0B0D12]" />
                  Tokens {((tokensUsd / totalPortfolioUsd) * 100).toFixed(0)}%
                </span>
              )}
              {anchorsUsd > 0 && (
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-indigo-500" />
                  ETH / Anchors {((anchorsUsd / totalPortfolioUsd) * 100).toFixed(0)}%
                </span>
              )}
              {vaultsUsd > 0 && (
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-amber-500" />
                  Vaults {((vaultsUsd / totalPortfolioUsd) * 100).toFixed(0)}%
                </span>
              )}
            </div>
          </div>
          <div className="w-full h-2 rounded-full bg-[#ECEEF2] overflow-hidden flex">
            {stakedMrdnUsd > 0 && (
              <div className="bg-emerald-500 h-full" style={{ width: `${(stakedMrdnUsd / totalPortfolioUsd) * 100}%` }} />
            )}
            {tokensUsd > 0 && (
              <div className="bg-[#0B0D12] h-full" style={{ width: `${(tokensUsd / totalPortfolioUsd) * 100}%` }} />
            )}
            {anchorsUsd > 0 && (
              <div className="bg-indigo-500 h-full" style={{ width: `${(anchorsUsd / totalPortfolioUsd) * 100}%` }} />
            )}
            {vaultsUsd > 0 && (
              <div className="bg-amber-500 h-full" style={{ width: `${(vaultsUsd / totalPortfolioUsd) * 100}%` }} />
            )}
          </div>
        </section>
      )}

      {actionMsg && (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs font-medium text-emerald-800">
          {actionMsg}
        </div>
      )}
      {actionErr && (
        <div className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-xs font-medium text-red-700">
          {actionErr}
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {(
          [
            ["defi", `Staking & LP (${(stakedMrdn > 0 ? 1 : 0) + lpPositions.length})`, Droplets],
            ["holdings", `Holdings (${tokenHoldings.length})`, Coins],
            ["created", `Created (${createdTokens.length})`, Sparkles],
            ["vaults", `Vaults (${vaultHoldings.length})`, Layers],
            ["assets", `Wallet Assets (${anchorBalances.length})`, Wallet],
            ["send", "Send Token", Send],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold transition whitespace-nowrap ${
              tab === id
                ? "bg-[#0B0D12] text-white"
                : "bg-white border border-[#E2E4EA] text-[#525866] hover:text-[#0B0D12]"
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            {label}
          </button>
        ))}
      </div>

      {/* Tab Content: Staking & LP */}
      {tab === "defi" && (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Staking Position Card */}
          <div className="swiss-card rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Trophy className="w-4 h-4 text-emerald-600" />
                <h2 className="text-sm font-bold text-[#0B0D12]">$MRDN Staking (3× S1 Boost)</h2>
              </div>
              <Link
                to="/stake"
                className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#0B0D12] text-white text-[11px] font-semibold"
              >
                Manage Stake <ArrowUpRight className="w-3 h-3" />
              </Link>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-2xl bg-[#FAFAF8] border border-[#E2E4EA] p-3.5">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6B7280]">Staked Balance</div>
                <div className="font-mono text-lg font-bold text-[#0B0D12] mt-1 tabular-nums">
                  {formatCompact(stakedMrdn)} $MRDN
                </div>
                <div className="text-[11px] font-mono text-[#6B7280]">{formatUsd(stakedMrdnUsd)}</div>
              </div>
              <div className="rounded-2xl bg-[#FAFAF8] border border-[#E2E4EA] p-3.5">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6B7280]">Pending Yield</div>
                <div className="font-mono text-sm font-bold text-emerald-600 mt-1 tabular-nums">
                  {pendingWeth.toFixed(5)} WETH
                </div>
                <div className="text-[11px] font-mono text-[#525866] tabular-nums">
                  + {formatCompact(pendingMrdn)} $MRDN
                </div>
              </div>
            </div>
            <div className="flex items-center justify-between text-xs pt-1 border-t border-[#ECEEF2]">
              <span className="text-[#6B7280]">Season 1 Points from Staking (3×)</span>
              <Link to="/leaderboard" className="font-mono font-bold text-emerald-600 hover:underline tabular-nums">
                {s1PointsStaked.toLocaleString("en-US")} pts →
              </Link>
            </div>
          </div>

          {/* Uniswap V4 LP Positions Card */}
          <div className="swiss-card rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Droplets className="w-4 h-4 text-emerald-600" />
                <h2 className="text-sm font-bold text-[#0B0D12]">Uniswap V4 LP NFTs ({lpPositions.length})</h2>
              </div>
              <Link
                to="/pools"
                className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#0B0D12] text-white text-[11px] font-semibold"
              >
                Manage LP <ArrowUpRight className="w-3 h-3" />
              </Link>
            </div>

            {lpPositions.length === 0 ? (
              <div className="rounded-2xl bg-[#FAFAF8] border border-[#E2E4EA] p-5 text-center space-y-2">
                <p className="text-xs font-semibold text-[#0B0D12]">No active Uniswap V4 LP NFTs yet</p>
                <p className="text-[11px] text-[#6B7280]">
                  Farm up to 1% V4 trading fees on Ink with concentrated CLMM ranges.
                </p>
                <Link
                  to="/pools"
                  className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-800"
                >
                  Explore Top Yield Pools →
                </Link>
              </div>
            ) : (
              <div className="divide-y divide-[#ECEEF2]">
                {lpPositions.map((lp) => (
                  <div key={lp.tokenId.toString()} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="font-bold text-[#0B0D12] inline-flex items-center gap-1.5">
                        {lp.symbol0} / {lp.symbol1}
                        <span className="px-1.5 py-0.5 rounded-full bg-[#F3F4F6] text-[10px] font-mono text-[#525866]">
                          {(lp.fee / 10000).toFixed(lp.fee < 1000 ? 2 : 1).replace(/\.0$/, "")}%
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-[#6B7280]">
                        NFT #{lp.tokenId.toString()} · {lp.isFull ? "Full Range" : `${lp.tickLower} → ${lp.tickUpper}`}
                      </div>
                    </div>
                    <Link
                      to="/pools"
                      className="px-2.5 py-1 rounded-full bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[11px] font-semibold text-[#0B0D12] shrink-0"
                    >
                      Claim / Edit
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Tab Content */}
      {tab === "created" && (
        <section className="space-y-3">
          {createdTokens.length === 0 ? (
            <div className="swiss-card rounded-3xl p-10 text-center space-y-3">
              <p className="text-sm font-semibold text-[#0B0D12]">No tokens launched from this wallet yet</p>
              <p className="text-xs text-[#6B7280]">
                Launch your first token paired with ETH, USDC, or any of the 13 DEX-liquid wrapped Ink xStocks.
              </p>
              <Link
                to="/create"
                className="swiss-btn-primary px-5 py-2.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                Create a token
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {createdTokens.map((t) => (
                <div key={t.address} className="swiss-card rounded-2xl p-5 flex flex-col justify-between gap-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <TokenAvatar symbol={t.symbol} imageURI={t.imageURI} size="md" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-sm text-[#0B0D12] truncate">{t.name}</span>
                          <span className="text-xs font-mono text-[#6B7280]">${t.symbol}</span>
                        </div>
                        <div className="flex items-center gap-1.5 mt-1">
                          <StockBadge symbol={t.anchorSymbol} size="sm" />
                          <span className="text-[11px] text-[#6B7280]">
                            Paired with {getPairTicker(t.anchorSymbol)} · {(t.tradeFeeBps / 100).toFixed(1)}% fee
                          </span>
                        </div>
                      </div>
                    </div>
                    <Link
                      to={`/tokens/${t.address}`}
                      className="p-2 rounded-xl bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#0B0D12] transition"
                      title="Open token page"
                    >
                      <ArrowUpRight className="w-4 h-4" />
                    </Link>
                  </div>

                  <div className="grid grid-cols-3 gap-2 rounded-xl bg-[#F8F9FA] p-3 text-xs">
                    <div>
                      <div className="text-[10px] text-[#6B7280]">FDV</div>
                      <div className="font-mono font-semibold text-[#0B0D12]">{formatUsd(t.fdvUsd)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#6B7280]">Volume</div>
                      <div className="font-mono font-semibold text-[#0B0D12]">{formatUsd(t.volume24hUsd)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#6B7280]">Unclaimed</div>
                      <div className="font-mono font-semibold text-emerald-700">{formatUsd(t.unclaimedFeesUsd)}</div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <Link
                      to={`/tokens/${t.address}`}
                      className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#0B0D12] transition"
                    >
                      Trade & Chart
                    </Link>
                    <button
                      type="button"
                      disabled={busyAddr === t.address}
                      onClick={() => handleCycleFees(t)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white transition"
                    >
                      {busyAddr === t.address ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Flame className="w-3.5 h-3.5" />
                      )}
                      Claim / Cycle fees
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === "holdings" && (
        <section className="swiss-card rounded-3xl overflow-hidden">
          {tokenHoldings.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <p className="text-sm font-semibold text-[#0B0D12]">No MERIDIAN token holdings yet</p>
              <p className="text-xs text-[#6B7280]">Tokens you buy on MERIDIAN will appear here with live USD value.</p>
              <Link to="/tokens" className="inline-block mt-2 text-xs font-semibold text-emerald-700 hover:underline">
                Explore markets →
              </Link>
            </div>
          ) : (
            <div className="divide-y divide-[#ECEEF2]">
              {tokenHoldings.map(({ token: t, balance, valueUsd }) => (
                <Link
                  key={t.address}
                  to={`/tokens/${t.address}`}
                  className="flex items-center justify-between gap-4 px-5 py-4 hover:bg-[#F8F9FA] transition"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <TokenAvatar symbol={t.symbol} imageURI={t.imageURI} size="sm" />
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-[#0B0D12] truncate">
                        {t.name} <span className="font-mono text-xs text-[#6B7280]">${t.symbol}</span>
                      </div>
                      <div className="text-[11px] text-[#6B7280]">Pair: {getPairTicker(t.anchorSymbol)}</div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono text-sm font-semibold text-[#0B0D12]">{formatUsd(valueUsd)}</div>
                    <div className="font-mono text-[11px] text-[#6B7280]">
                      {formatCompact(balance)} ${t.symbol}
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === "vaults" && (
        <section className="swiss-card rounded-3xl overflow-hidden">
          {vaultHoldings.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <p className="text-sm font-semibold text-[#0B0D12]">No MeridianX vault positions yet</p>
              <p className="text-xs text-[#6B7280]">Mint 2x–5x leveraged xStock vault shares on Ink Mainnet.</p>
              <Link to="/deepx" className="inline-block mt-2 text-xs font-semibold text-emerald-700 hover:underline">
                Open MeridianX Vaults →
              </Link>
            </div>
          ) : (
            <div className="divide-y divide-[#ECEEF2]">
              {vaultHoldings.map(({ vault: v, shares, valueUsd }) => (
                <Link
                  key={v.address}
                  to="/deepx"
                  className="flex items-center justify-between gap-4 px-5 py-4 hover:bg-[#F8F9FA] transition"
                >
                  <div className="flex items-center gap-3">
                    <StockBadge symbol={v.anchorSymbol} size="sm" />
                    <div>
                      <div className="font-semibold text-sm text-[#0B0D12]">
                        {v.name}{" "}
                        <span className="ml-1 px-1.5 py-0.5 rounded bg-violet-100 text-violet-700 font-mono text-[10px]">
                          {v.leverage}x
                        </span>
                      </div>
                      <div className="text-[11px] text-[#6B7280]">NAV: {formatUsd(v.navUsd)}</div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono text-sm font-semibold text-[#0B0D12]">{formatUsd(valueUsd)}</div>
                    <div className="font-mono text-[11px] text-[#6B7280]">
                      {shares.toFixed(4)} {v.symbol}
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === "assets" && (
        <section className="swiss-card rounded-3xl overflow-hidden">
          <div className="divide-y divide-[#ECEEF2]">
            {anchorBalances.map((a) => (
              <div key={`${a.ticker}-${a.isNative ? "native" : "erc20"}`} className="flex items-center justify-between gap-4 px-5 py-4">
                <div className="flex items-center gap-3">
                  <StockBadge symbol={a.symbol} size="sm" />
                  <div>
                    <div className="font-semibold text-sm text-[#0B0D12] flex items-center gap-2">
                      {a.ticker}
                      {a.isNative && (
                        <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700">
                          Native Gas &amp; Pair
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-[#6B7280]">{a.name}</div>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  {a.isWeth && wethBalWei > 0n && (
                    <button
                      type="button"
                      disabled={unwrapping}
                      onClick={handleUnwrapWeth}
                      className="px-3 py-1.5 rounded-full text-[11px] font-semibold bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#0B0D12] transition"
                    >
                      {unwrapping ? "Unwrapping..." : "Unwrap → ETH"}
                    </button>
                  )}
                  <div className="text-right">
                    <div className="font-mono text-sm font-semibold text-[#0B0D12]">{formatUsd(a.valueUsd)}</div>
                    <div className="font-mono text-[11px] text-[#6B7280]">
                      {a.balance.toFixed(a.balance < 1 ? 5 : 3)} {a.ticker}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
      {tab === "send" && (
        <section className="swiss-card rounded-3xl p-6 max-w-xl space-y-5">
          <div>
            <h2 className="font-serif text-2xl text-[#0B0D12]">Send Token</h2>
            <p className="text-xs text-[#6B7280] mt-0.5">
              Transfer native ETH or any ERC-20 token on {activeChain.name} directly from your wallet.
            </p>
          </div>

          {(() => {
            const sendableOptions: Array<{
              key: string;
              label: string;
              symbol: string;
              balance: number;
              decimals: number;
              address?: Address;
              isNative?: boolean;
            }> = [
              {
                key: "ETH_NATIVE",
                label: `ETH (Native) — ${nativeEth.toFixed(5)} ETH`,
                symbol: "ETH",
                balance: nativeEth,
                decimals: 18,
                isNative: true,
              },
              ...anchorBalances
                .filter((a) => !a.isNative && a.address && a.balance > 0)
                .map((a) => ({
                  key: `ERC20_${a.address}`,
                  label: `${a.ticker} — ${a.balance.toFixed(a.balance < 1 ? 5 : 3)} ${a.ticker}`,
                  symbol: a.ticker,
                  balance: a.balance,
                  decimals: getAnchorDecimals(a.symbol),
                  address: a.address,
                })),
              ...tokenHoldings.map((h) => ({
                key: `ERC20_${h.token.address}`,
                label: `$${h.token.symbol} — ${formatCompact(h.balance)} $${h.token.symbol}`,
                symbol: h.token.symbol,
                balance: h.balance,
                decimals: 18,
                address: h.token.address,
              })),
            ];
            const selectedOpt =
              sendAssetKey === "CUSTOM"
                ? {
                    key: "CUSTOM",
                    label: "Custom ERC-20",
                    symbol: customMeta?.symbol || "TOKEN",
                    balance: customMeta?.balance || 0,
                    decimals: customMeta?.decimals ?? 18,
                    address: isAddress(customTokenAddr) ? (customTokenAddr as Address) : undefined,
                  }
                : sendableOptions.find((o) => o.key === sendAssetKey) || sendableOptions[0];

            const lookupCustom = async (val: string) => {
              setCustomTokenAddr(val);
              setCustomMeta(null);
              if (!isAddress(val) || !address) return;
              try {
                const erc20Min = [
                  { type: "function", name: "symbol", stateMutability: "view", inputs: [], outputs: [{ type: "string" }] },
                  { type: "function", name: "decimals", stateMutability: "view", inputs: [], outputs: [{ type: "uint8" }] },
                  { type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ type: "address" }], outputs: [{ type: "uint256" }] },
                ] as const;
                const [sym, dec, bal] = await Promise.all([
                  publicClient.readContract({ address: val as Address, abi: erc20Min, functionName: "symbol" }).catch(() => "TOKEN"),
                  publicClient.readContract({ address: val as Address, abi: erc20Min, functionName: "decimals" }).catch(() => 18),
                  publicClient.readContract({ address: val as Address, abi: erc20Min, functionName: "balanceOf", args: [address] }).catch(() => 0n),
                ]);
                setCustomMeta({ symbol: sym, decimals: Number(dec), balance: Number(formatUnits(bal, Number(dec))) });
              } catch {}
            };

            const applyPct = (pct: number) => {
              const max = selectedOpt.isNative
                ? Math.max(0, selectedOpt.balance - 0.0002)
                : selectedOpt.balance;
              const val = pct === 1 ? max : max * pct;
              setSendAmount(val > 0 ? val.toFixed(6).replace(/\.?0+$/, "") : "");
            };

            const executeSend = async () => {
              setSendErr(null);
              setSendTxHash(null);
              if (!address || !walletClient) {
                setSendErr("Wallet not connected.");
                return;
              }
              if (!isAddress(sendTo.trim())) {
                setSendErr("Enter a valid 0x recipient address.");
                return;
              }
              const amtNum = Number(sendAmount);
              if (!Number.isFinite(amtNum) || amtNum <= 0) {
                setSendErr("Enter a valid amount.");
                return;
              }
              setSending(true);
              try {
                if (chainId !== selectedChainId) await switchChain(selectedChainId);
                let hash: `0x${string}`;
                if (selectedOpt.isNative) {
                  hash = await walletClient.sendTransaction({
                    account: address,
                    chain: walletClient.chain,
                    to: sendTo.trim() as Address,
                    value: parseEther(sendAmount),
                  });
                } else {
                  if (!selectedOpt.address) throw new Error("Select a valid token address.");
                  const transferAbi = [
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
                  hash = await walletClient.writeContract({
                    address: selectedOpt.address,
                    abi: transferAbi,
                    functionName: "transfer",
                    args: [sendTo.trim() as Address, parseUnits(sendAmount, selectedOpt.decimals)],
                    account: address,
                    chain: walletClient.chain,
                  });
                }
                await publicClient.waitForTransactionReceipt({ hash });
                setSendTxHash(hash);
                setSendAmount("");
                await fetchWalletPositions();
              } catch (e: any) {
                setSendErr(e?.shortMessage || e?.message || "Transfer failed");
              } finally {
                setSending(false);
              }
            };

            return (
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#374151]">Asset</label>
                  <select
                    value={sendAssetKey}
                    onChange={(e) => {
                      setSendAssetKey(e.target.value);
                      setSendAmount("");
                      setSendErr(null);
                    }}
                    className="w-full rounded-2xl bg-[#F8F9FA] border border-[#E2E4EA] px-4 py-3 text-sm font-medium text-[#0B0D12] focus:outline-none focus:border-[#0B0D12]"
                  >
                    {sendableOptions.map((o) => (
                      <option key={o.key} value={o.key}>
                        {o.label}
                      </option>
                    ))}
                    <option value="CUSTOM">Custom ERC-20 contract address…</option>
                  </select>
                </div>

                {sendAssetKey === "CUSTOM" && (
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-[#374151]">ERC-20 Contract Address</label>
                    <input
                      type="text"
                      value={customTokenAddr}
                      onChange={(e) => lookupCustom(e.target.value)}
                      placeholder="0x..."
                      className="w-full rounded-2xl bg-[#F8F9FA] border border-[#E2E4EA] px-4 py-3 text-xs font-mono text-[#0B0D12] focus:outline-none focus:border-[#0B0D12]"
                    />
                    {customMeta && (
                      <div className="text-[11px] font-mono text-emerald-700">
                        Detected {customMeta.symbol} · Balance: {customMeta.balance.toFixed(4)}
                      </div>
                    )}
                  </div>
                )}

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#374151]">Recipient Address</label>
                  <input
                    type="text"
                    value={sendTo}
                    onChange={(e) => setSendTo(e.target.value)}
                    placeholder="0x..."
                    className="w-full rounded-2xl bg-[#F8F9FA] border border-[#E2E4EA] px-4 py-3 text-xs font-mono text-[#0B0D12] focus:outline-none focus:border-[#0B0D12]"
                  />
                </div>

                <div className="rounded-2xl bg-[#F8F9FA] border border-[#E6E7EC] p-4 space-y-2.5">
                  <div className="flex items-center justify-between text-xs text-[#6B7280]">
                    <span>Amount ({selectedOpt.symbol})</span>
                    <span className="font-mono">
                      Balance: {selectedOpt.balance.toFixed(selectedOpt.balance < 1 ? 5 : 3)} {selectedOpt.symbol}
                    </span>
                  </div>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={sendAmount}
                    onChange={(e) => setSendAmount(e.target.value)}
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
                        onClick={() => applyPct(pct as number)}
                        className="px-2.5 py-1 rounded-lg bg-white border border-[#E2E4EA] hover:border-[#0B0D12] text-[10px] font-semibold text-[#374151] transition"
                      >
                        {lbl as string}
                      </button>
                    ))}
                  </div>
                </div>

                {sendErr && (
                  <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700">
                    {sendErr}
                  </div>
                )}
                {sendTxHash && (
                  <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-800 flex items-center justify-between">
                    <span>Transfer confirmed on Ink!</span>
                    <a
                      href={getExplorerUrl(selectedChainId, "tx", sendTxHash)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-semibold underline"
                    >
                      View tx <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                )}

                <button
                  type="button"
                  disabled={sending}
                  onClick={executeSend}
                  className="w-full swiss-btn-primary py-3.5 rounded-2xl text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  {sending ? "Sending…" : `Send ${selectedOpt.symbol}`}
                </button>
              </div>
            );
          })()}
        </section>
      )}
    </main>
  );
}
