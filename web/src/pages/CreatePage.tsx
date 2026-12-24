import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { parseEther, parseUnits, formatUnits, decodeEventLog, getContractAddress, isAddress, keccak256, toHex, zeroAddress, zeroHash, type Address } from "viem";
import {
  Loader2,
  Check,
  Upload,
  Search,
  Shield,
  Plus,
  Trash2,
  ExternalLink,
  X,
} from "lucide-react";
import { useWallet } from "../context/WalletContext";
import { useDeployment, useLaunchpadData } from "../hooks/useLaunchpadData";
import { ANCHOR_TOKEN_ABI, WETH_ABI } from "../config/abis";
import { getChainById } from "../config/chains";
import { getPairTicker, getAnchorDecimals } from "../config/stocks";
import { StockBadge, TokenAvatar, formatUsd, formatCompact } from "../components/Brand";
import {
  BanknoteTokenPreviewCard,
  EngravedCoinsIcon,
  EngravedTempleIcon,
  EngravedBullIcon,
  EngravedHandCoinIcon,
  EngravedBurnFlameIcon,
  EngravedLaurelCoinsIcon,
  EngravedCompassPieIcon,
} from "../components/BanknoteArt";
import { LAUNCHES_PAUSED, LAUNCHES_PAUSED_MESSAGE } from "../config/launchStatus";
import { MERIDIAN_V4_ADDRESSES, MERIDIAN_V4_FACTORY_ABI } from "../config/v4";

type FeeRoute = "holders" | "you" | "social" | "split" | "other";
type SocialPlatform = "x" | "kick" | "twitch" | "github";

const MERIDIAN_SOCIAL_ESCROW: Address = "0xDbd24cDeDc947B820b23ac47BD7B66A81C2Bf171";

const SOCIAL_PLATFORMS: Array<{
  id: SocialPlatform;
  label: string;
  placeholder: string;
  profileUrl: (handle: string) => string;
}> = [
  { id: "x", label: "X", placeholder: "@username", profileUrl: (h) => `https://x.com/${h}` },
  { id: "kick", label: "Kick", placeholder: "@username", profileUrl: (h) => `https://kick.com/${h}` },
  { id: "twitch", label: "Twitch", placeholder: "@username", profileUrl: (h) => `https://twitch.tv/${h}` },
  { id: "github", label: "GitHub", placeholder: "@username", profileUrl: (h) => `https://github.com/${h}` },
];

const RECOMMENDED_ANCHORS = [
  { symbol: "ETH", note: "Native Ink Wrapped Ether (WETH). Most universal crypto pair." },
  { symbol: "USDC", note: "Official Circle USDC on Ink. Stable dollar pricing & fees." },
  { symbol: "NVDA", note: "Top liquid AI equity xStock on Ink. Fees paid in NVDAx." },
];

const SUPPLY_PRESETS: Array<{ label: string; value: number }> = [
  { label: "1B", value: 1_000_000_000 },
  { label: "10B", value: 10_000_000_000 },
  { label: "100B", value: 100_000_000_000 },
  { label: "1T", value: 1_000_000_000_000 },
];

const FEE_TIERS = [1, 2, 3, 5, 10]; // %

function renderHdImageDataUrl(file: File, size = 512): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Failed to read file"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Invalid image"));
      img.onload = () => {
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

        // Prefer crisp WebP; fall back to high-quality JPEG on browsers without WebP encoding (e.g. older Safari)
        const webp = canvas.toDataURL("image/webp", 0.9);
        if (webp.startsWith("data:image/webp") && webp.length < 320_000) {
          return resolve(webp);
        }
        const jpg = canvas.toDataURL("image/jpeg", 0.88);
        resolve(jpg);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

async function uploadTokenImage(file: File): Promise<string> {
  const hdDataUrl = await renderHdImageDataUrl(file, 512);
  try {
    const res = await fetch("/api/upload-image", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dataUrl: hdDataUrl }),
    });
    if (res.ok) {
      const json = (await res.json()) as { url?: string };
      if (json.url) return json.url;
    }
  } catch {}
  // Fallback if API endpoint is unavailable (e.g. local dev)
  return renderHdImageDataUrl(file, 96);
}

export function CreatePage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const {
    isConnected,
    address,
    walletClient,
    publicClient,
    selectedChainId,
    setShowConnectModal,
    switchChain,
    chainId,
  } = useWallet();
  const { deployment, isDeployed } = useDeployment();
  const { anchors, refresh } = useLaunchpadData();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Step 1: Identity
  const [name, setName] = useState("");
  const [symbol, setSymbol] = useState("");
  const [imageURI, setImageURI] = useState("");
  const [imageUploading, setImageUploading] = useState(false);
  const [description, setDescription] = useState("");
  const [website, setWebsite] = useState("");
  const [twitter, setTwitter] = useState("");
  const [telegram, setTelegram] = useState("");
  const [discord, setDiscord] = useState("");

  // Step 2: The Market
  const [anchorSymbol, setAnchorSymbol] = useState(searchParams.get("anchor")?.toUpperCase() || "NVDA");
  const [stockSearch, setStockSearch] = useState("");
  const [marketTab, setMarketTab] = useState<"all" | "stock" | "crypto">("all");
  const [supplyNum, setSupplyNum] = useState<number>(1_000_000_000);
  const [supplyInput, setSupplyInput] = useState("1,000,000,000");
  const [openingMcapUsd, setOpeningMcapUsd] = useState<number>(4000);

  // Step 3: Fees
  const [feeRoute, setFeeRoute] = useState<FeeRoute>("holders");
  const [feePct, setFeePct] = useState<number>(1);
  const [otherWallet, setOtherWallet] = useState("");
  const [socialPlatform, setSocialPlatform] = useState<SocialPlatform>("x");
  const [socialHandle, setSocialHandle] = useState("");
  const [splits, setSplits] = useState<Array<{ addr: string; pct: string }>>([
    { addr: "", pct: "50" },
    { addr: "", pct: "50" },
  ]);

  // Step 4: Anti-snipe
  const [antiSnipe, setAntiSnipe] = useState(true);

  // Step 5: First buy
  const [initialBuy, setInitialBuy] = useState("");
  const [slippagePct, setSlippagePct] = useState(1);
  const [anchorBalance, setAnchorBalance] = useState<number>(0);
  const [anchorBalanceRaw, setAnchorBalanceRaw] = useState<bigint>(0n);

  const [submitting, setSubmitting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activeChain = getChainById(selectedChainId);
  const selectedAnchorObj = anchors.find((a) => a.symbol === anchorSymbol) ?? anchors[0];
  const anchorDecimals = selectedAnchorObj?.decimals ?? getAnchorDecimals(anchorSymbol);
  const WETH_ADDR = "0x4200000000000000000000000000000000000006";
  const isEthPair = selectedAnchorObj?.address?.toLowerCase() === WETH_ADDR;
  const pairTicker = isEthPair ? "ETH" : selectedAnchorObj?.xSymbol ?? getPairTicker(anchorSymbol);

  useEffect(() => {
    const param = searchParams.get("anchor")?.toUpperCase();
    if (param && anchors.some((a) => a.symbol === param)) {
      setAnchorSymbol(param);
    }
  }, [searchParams, anchors]);

  // Live anchor wallet balance (decimals-aware: 6 for USDC, 8 for kBTC, 18 for WETH/xStocks)
  useEffect(() => {
    if (!address || !selectedAnchorObj?.address) {
      setAnchorBalance(0);
      setAnchorBalanceRaw(0n);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const bal = await publicClient.readContract({
          address: selectedAnchorObj.address,
          abi: ANCHOR_TOKEN_ABI,
          functionName: "balanceOf",
          args: [address],
        });
        let totalBal = bal;
        if (selectedAnchorObj.address.toLowerCase() === WETH_ADDR) {
          const nativeBal = await publicClient.getBalance({ address });
          totalBal = bal + nativeBal;
        }
        if (!cancelled) {
          setAnchorBalanceRaw(totalBal);
          setAnchorBalance(Number(formatUnits(totalBal, anchorDecimals)));
        }
      } catch {
        if (!cancelled) {
          setAnchorBalanceRaw(0n);
          setAnchorBalance(0);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [address, selectedAnchorObj?.address, anchorDecimals, publicClient]);

  const handleFile = async (file: File | null) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setError("Image must be under 5 MB.");
      return;
    }
    setError(null);
    setImageUploading(true);
    try {
      const url = await uploadTokenImage(file);
      setImageURI(url);
    } catch {
      setError("Could not process image file.");
    } finally {
      setImageUploading(false);
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const item = Array.from(e.clipboardData.items).find((i) => i.type.startsWith("image/"));
    if (item) {
      const file = item.getAsFile();
      if (file) handleFile(file);
    }
  };

  const handleSupplyChange = (raw: string) => {
    const digits = raw.replace(/[^0-9]/g, "");
    if (!digits) {
      setSupplyInput("");
      setSupplyNum(1_000_000_000);
      return;
    }
    const n = Math.min(1_000_000_000_000_000, Math.max(1, Number(digits)));
    setSupplyNum(n);
    setSupplyInput(n.toLocaleString("en-US"));
  };

  const selectSupplyPreset = (val: number) => {
    setSupplyNum(val);
    setSupplyInput(val.toLocaleString("en-US"));
  };

  const stockCount = useMemo(() => anchors.filter((a) => (a.category ?? "stock") === "stock").length, [anchors]);

  const filteredAnchors = useMemo(() => {
    const q = stockSearch.trim().toLowerCase();
    return anchors.filter((a) => {
      const cat = a.category ?? "stock";
      if (marketTab !== "all" && cat !== marketTab) return false;
      if (!q) return true;
      return (
        a.symbol.toLowerCase().includes(q) ||
        (a.xSymbol ?? "").toLowerCase().includes(q) ||
        a.name.toLowerCase().includes(q) ||
        a.address.toLowerCase().includes(q)
      );
    });
  }, [anchors, stockSearch, marketTab]);

  // Opening virtual reserve & first-buy preview math ($4,000 Montra-style opening MCAP)
  const openingMarketCapUsd = 4_000;
  const anchorPriceUsd = selectedAnchorObj?.priceUsd ?? 135;
  const virtualAnchorTokens = openingMarketCapUsd / anchorPriceUsd;
  const openingPriceUsd = openingMarketCapUsd / (supplyNum || 1_000_000_000);
  const firstBuyNum = Number(initialBuy) || 0;

  const estimatedFirstBuyTokens = useMemo(() => {
    if (firstBuyNum <= 0) return 0;
    const feeFrac = feePct / 100;
    const netAnchor = firstBuyNum * (1 - feeFrac);
    let out = (netAnchor * supplyNum) / (virtualAnchorTokens + netAnchor);
    if (feeRoute === "holders") {
      out -= out * (feeFrac / 2);
    }
    return out;
  }, [firstBuyNum, feePct, supplyNum, virtualAnchorTokens, feeRoute]);

  const setBuyPct = (pct: number) => {
    if (anchorBalanceRaw <= 0n) return;
    const rawPart = pct >= 1 ? anchorBalanceRaw : (anchorBalanceRaw * BigInt(Math.round(pct * 10000))) / 10000n;
    const fullStr = formatUnits(rawPart, anchorDecimals);
    const [whole, frac = ""] = fullStr.split(".");
    const truncFrac = frac.slice(0, 6).replace(/0+$/, "");
    const val = truncFrac ? `${whole}.${truncFrac}` : whole;
    setInitialBuy(val || "0");
  };

  const cleanSocialHandle = socialHandle.trim().replace(/^@+/, "");
  const activeSocialMeta = SOCIAL_PLATFORMS.find((p) => p.id === socialPlatform) ?? SOCIAL_PLATFORMS[0];

  const feeRouteSummary =
    feeRoute === "holders"
      ? "Pays holders"
      : feeRoute === "you"
      ? "Pays you"
      : feeRoute === "social"
      ? cleanSocialHandle
        ? `${activeSocialMeta.label} · @${cleanSocialHandle}`
        : `${activeSocialMeta.label} account`
      : feeRoute === "split"
      ? `Split (${splits.length} wallets)`
      : "Custom wallet";

  const recipientPct = +(feePct * 0.6).toFixed(2);
  const protocolPct = +(feePct * 0.4).toFixed(2);

  const handleLaunch = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatusMsg(null);

    if (LAUNCHES_PAUSED) {
      setError(LAUNCHES_PAUSED_MESSAGE);
      return;
    }

    if (!isConnected || !walletClient || !address) {
      setShowConnectModal(true);
      return;
    }
    if (!name.trim() || !symbol.trim()) {
      setError("Enter a token name and symbol.");
      return;
    }
    if (supplyNum < 1_000_000_000 || supplyNum > 1_000_000_000_000_000) {
      setError("Supply must be between 1,000,000,000 (1B) and 1,000,000,000,000,000 (1Q).");
      return;
    }
    if (!isDeployed || !deployment || !selectedAnchorObj) {
      setError("Factory contract is not deployed on this network.");
      return;
    }

    // Build fee recipients & shares
    let feeMode = 1; // 0=wallet, 1=holders/burn, 2=split
    let feeRecipients: Address[] = [address];
    let feeSharesBps: number[] = [10000];

    if (feeRoute === "you") {
      feeMode = 0;
      feeRecipients = [address];
      feeSharesBps = [10000];
    } else if (feeRoute === "holders") {
      feeMode = 1;
      feeRecipients = [address];
      feeSharesBps = [10000];
    } else if (feeRoute === "social") {
      if (!cleanSocialHandle || !/^[a-zA-Z0-9_.-]{1,39}$/.test(cleanSocialHandle)) {
        setError(`Enter a valid ${activeSocialMeta.label} username (letters, numbers, _, -, .).`);
        return;
      }
      feeMode = 0;
      feeRecipients = [MERIDIAN_SOCIAL_ESCROW];
      feeSharesBps = [10000];
    } else if (feeRoute === "other") {
      if (!isAddress(otherWallet.trim())) {
        setError("Enter a valid 0x recipient wallet address.");
        return;
      }
      feeMode = 0;
      feeRecipients = [otherWallet.trim() as Address];
      feeSharesBps = [10000];
    } else if (feeRoute === "split") {
      feeMode = 2;
      let totalPct = 0;
      const recips: Address[] = [];
      const shares: number[] = [];
      for (const s of splits) {
        if (!isAddress(s.addr.trim())) {
          setError("Every split recipient must be a valid 0x address.");
          return;
        }
        const p = Number(s.pct);
        if (!p || p <= 0) {
          setError("Every split share must be greater than 0%.");
          return;
        }
        totalPct += p;
        recips.push(s.addr.trim() as Address);
        shares.push(Math.round(p * 100));
      }
      if (Math.abs(totalPct - 100) > 0.01) {
        setError(`Split percentages must sum to 100% (currently ${totalPct}%).`);
        return;
      }
      const bpsSum = shares.reduce((a, b) => a + b, 0);
      shares[shares.length - 1] += 10000 - bpsSum;
      feeRecipients = recips;
      feeSharesBps = shares;
    }

    const socialsObj: Record<string, string> = {};
    if (website.trim()) socialsObj.website = website.trim();
    if (twitter.trim()) socialsObj.twitter = twitter.trim();
    if (telegram.trim()) socialsObj.telegram = telegram.trim();
    if (discord.trim()) socialsObj.discord = discord.trim();
    if (feeRoute === "social" && cleanSocialHandle) {
      socialsObj.feeSocialPlatform = socialPlatform;
      socialsObj.feeSocialHandle = cleanSocialHandle;
    }
    const socialsStr = Object.keys(socialsObj).length > 0 ? JSON.stringify(socialsObj) : "";

    setSubmitting(true);
    try {
      if (chainId !== selectedChainId) {
        setStatusMsg(`Switching wallet to ${activeChain.name}...`);
        await switchChain(selectedChainId);
      }

      const buyAmtWei = firstBuyNum > 0 ? parseUnits(String(initialBuy), anchorDecimals) : 0n;
      const totalSupplyWei = BigInt(Math.floor(supplyNum)) * 10n ** 18n;
      const safeImageURI = imageURI.trim();
      if (safeImageURI.length > 2400) {
        setError("Image data is too large for on-chain storage. Please re-upload the image or use an https:// image URL.");
        setSubmitting(false);
        return;
      }

      // 100% Uniswap V4 Launch via MeridianV4Factory (Native ETH 0x0, USDC & xStocks)
      const v4QuoteToken: Address = isEthPair ? zeroAddress : selectedAnchorObj.address;
      const v4BaseFee = feePct * 10_000; // hundredths of a bip (1% = 10_000)
      const v4SocialHash =
        feeRoute === "social" && socialHandle.trim()
          ? keccak256(toHex(`${socialPlatform}:${socialHandle.trim().replace(/^@+/, "").toLowerCase()}`))
          : zeroHash;
      const v4CreatorRecipient = feeRoute === "social" ? zeroAddress : address;

      // Predict exact CREATE token address so single-sided LP ticks match currency0/currency1 ordering
      let tokenIsCurrency1 = true;
      if (v4QuoteToken !== zeroAddress) {
        const factoryNonce = await publicClient.getTransactionCount({
          address: MERIDIAN_V4_ADDRESSES.factory,
        });
        const predictedToken = getContractAddress({
          from: MERIDIAN_V4_ADDRESSES.factory,
          nonce: BigInt(factoryNonce),
        });
        tokenIsCurrency1 = predictedToken.toLowerCase() > v4QuoteToken.toLowerCase();
      }

      // Compute exact opening sqrtPriceX96, ticks & single-sided liquidity from chosen Opening MCAP
      const quoteDecimals = anchorSymbol === "USDC" ? 6 : 18;
      const anchorUsd = selectedAnchorObj?.priceUsd || (anchorSymbol === "USDC" ? 1 : 2500);
      const targetMcap = Math.max(1000, openingMcapUsd);
      const rawTokenPerQuote =
        ((supplyNum * anchorUsd) / targetMcap) * 10 ** (18 - quoteDecimals);

      let initialSqrtPriceX96: bigint;
      let tickLower: number;
      let tickUpper: number;
      let v4Liquidity: bigint;

      if (tokenIsCurrency1) {
        const sqrtP = Math.sqrt(rawTokenPerQuote);
        initialSqrtPriceX96 =
          (BigInt(Math.max(1, Math.floor(sqrtP * 1_000_000))) * (1n << 96n)) / 1_000_000n;
        const curTick = Math.floor(Math.log(rawTokenPerQuote) / Math.log(1.0001));
        tickUpper = Math.min(887220, Math.floor((curTick - 60) / 60) * 60);
        tickLower = Math.max(-887220, tickUpper - 60000);
        const deltaSqrt = Math.max(
          1e-9,
          Math.pow(1.0001, tickUpper / 2) - Math.pow(1.0001, tickLower / 2)
        );
        const liqNum = Math.floor((Number(totalSupplyWei) * 0.95) / deltaSqrt);
        v4Liquidity = liqNum > 0 ? BigInt(liqNum) : 10n ** 18n;
      } else {
        const rawQuotePerToken = 1 / rawTokenPerQuote;
        const sqrtP = Math.sqrt(rawQuotePerToken);
        initialSqrtPriceX96 =
          (BigInt(Math.max(1, Math.floor(sqrtP * 1_000_000_000))) * (1n << 96n)) /
          1_000_000_000n;
        const curTick = Math.floor(Math.log(rawQuotePerToken) / Math.log(1.0001));
        tickLower = Math.max(-887220, Math.ceil((curTick + 60) / 60) * 60);
        tickUpper = Math.min(887220, tickLower + 60000);
        const invDelta = Math.max(
          1e-12,
          1 / Math.pow(1.0001, tickLower / 2) - 1 / Math.pow(1.0001, tickUpper / 2)
        );
        const liqNum = Math.floor((Number(totalSupplyWei) * 0.95) / invDelta);
        v4Liquidity = liqNum > 0 ? BigInt(liqNum) : 10n ** 18n;
      }

      const v4Args = [
        {
          name: name.trim(),
          symbol: symbol.trim().toUpperCase(),
          imageURI: safeImageURI,
          description: description.trim(),
          totalSupply: totalSupplyWei,
          quoteToken: v4QuoteToken,
          initialSqrtPriceX96,
          baseFee: v4BaseFee,
          antiSnipe,
          creatorRecipient: v4CreatorRecipient,
          socialHash: v4SocialHash,
          socials: socialsStr,
        },
        tickLower,
        tickUpper,
        v4Liquidity,
      ] as const;

      setStatusMsg(`Launching $${symbol.toUpperCase()} on Uniswap V4 (${pairTicker})...`);
      const v4Hash = await walletClient.writeContract({
        address: MERIDIAN_V4_ADDRESSES.factory,
        abi: MERIDIAN_V4_FACTORY_ABI,
        functionName: "launchTokenV4WithLiquidity",
        args: v4Args,
        chain: walletClient.chain,
        account: walletClient.account!,
      });
      const v4Receipt = await publicClient.waitForTransactionReceipt({ hash: v4Hash });
      if (v4Receipt.status === "reverted") {
        throw new Error(`V4 launch transaction reverted (${v4Hash.slice(0, 10)}…).`);
      }

      let newV4Token: `0x${string}` | null = null;
      for (const log of v4Receipt.logs) {
        try {
          const parsed = decodeEventLog({
            abi: MERIDIAN_V4_FACTORY_ABI,
            data: log.data,
            topics: log.topics,
          });
          if (parsed.eventName === "TokenLaunchedV4") {
            newV4Token = (parsed.args as any).token;
            break;
          }
        } catch {}
      }

      if (newV4Token && buyAmtWei > 0n) {
        const c0 = v4QuoteToken.toLowerCase() < newV4Token.toLowerCase() ? v4QuoteToken : newV4Token;
        const c1 = c0.toLowerCase() === v4QuoteToken.toLowerCase() ? newV4Token : v4QuoteToken;
        const zeroForOne = v4QuoteToken.toLowerCase() === c0.toLowerCase();

        if (v4QuoteToken !== zeroAddress) {
          const allowance = await publicClient.readContract({
            address: v4QuoteToken,
            abi: ANCHOR_TOKEN_ABI,
            functionName: "allowance",
            args: [address, MERIDIAN_V4_ADDRESSES.factory],
          });
          if (allowance < buyAmtWei) {
            setStatusMsg(`Approving ${initialBuy} ${pairTicker} for V4 first buy...`);
            const appHash = await walletClient.writeContract({
              address: v4QuoteToken,
              abi: ANCHOR_TOKEN_ABI,
              functionName: "approve",
              args: [MERIDIAN_V4_ADDRESSES.factory, buyAmtWei],
              chain: walletClient.chain,
              account: walletClient.account!,
            });
            await publicClient.waitForTransactionReceipt({ hash: appHash });
          }
        }

        setStatusMsg(`Executing ${pairTicker} first buy on V4 pool...`);
        const swapHash = await walletClient.writeContract({
          address: MERIDIAN_V4_ADDRESSES.factory,
          abi: MERIDIAN_V4_FACTORY_ABI,
          functionName: "swapExactIn",
          args: [
            {
              currency0: c0,
              currency1: c1,
              fee: MERIDIAN_V4_ADDRESSES.dynamicFeeFlag,
              tickSpacing: MERIDIAN_V4_ADDRESSES.defaultTickSpacing,
              hooks: MERIDIAN_V4_ADDRESSES.hook,
            },
            zeroForOne,
            buyAmtWei,
            0n,
          ],
          value: v4QuoteToken === zeroAddress ? buyAmtWei : 0n,
          chain: walletClient.chain,
          account: walletClient.account!,
        });
        await publicClient.waitForTransactionReceipt({ hash: swapHash });
      }

      await refresh();
      navigate(newV4Token ? `/tokens/${newV4Token}` : "/tokens");
    } catch (e: any) {
      setStatusMsg(null);
      setError(e?.shortMessage || e?.message || "Launch transaction failed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main onPaste={handlePaste} className="w-full max-w-6xl mx-auto px-4 sm:px-6 pt-8 pb-12 space-y-8">
      {/* Editorial Header */}
      <header className="space-y-2 max-w-2xl">
        <div className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
          <img src="/logos/ink.svg" alt="Ink" className="w-3.5 h-3.5 rounded-full" />
          MERIDIAN Launch Studio · {activeChain.name} Mainnet
        </div>
        <h1 className="font-serif text-4xl sm:text-5xl text-[#0B0D12] leading-tight">
          Launch a <em className="italic text-[#059669]">token</em>
        </h1>
        <p className="text-sm text-[#525866]">
          One transaction creates the token and seeds its xStock-anchored pool with the whole supply, locked for good.
        </p>
      </header>

      {LAUNCHES_PAUSED && (
        <div className="rounded-2xl bg-amber-50/90 border border-amber-200 px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="mt-1 w-2 h-2 rounded-full bg-amber-500 animate-pulse shrink-0" />
            <div className="space-y-0.5">
              <div className="text-sm font-semibold text-amber-950">
                Launches paused — Testing phase
              </div>
              <p className="text-xs text-amber-800 leading-relaxed">
                {LAUNCHES_PAUSED_MESSAGE}
              </p>
            </div>
          </div>
          <span className="inline-flex items-center px-3 py-1 rounded-full bg-amber-100 border border-amber-300/70 text-[11px] font-mono font-semibold text-amber-900 self-start sm:self-center shrink-0">
            SOON
          </span>
        </div>
      )}

      <form onSubmit={handleLaunch} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 5-Step Banknote Launch Flow */}
        <div className="lg:col-span-8 space-y-5">
          {/* STEP 1: IDENTITY */}
          <section className="banknote-card p-6 sm:p-7 space-y-5">
            <div className="flex items-center gap-3 pb-3 border-b border-[#DCE8E1]">
              <span className="w-7 h-7 bg-[#0B3B2C] text-[#F2F6F3] text-xs font-mono font-bold inline-flex items-center justify-center">
                1
              </span>
              <h2 className="font-serif text-2xl text-[#0B3B2C]">Identity</h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-[#374151]">Name</label>
                  <span className="text-[11px] font-mono text-[#8A909E]">{name.length}/48</span>
                </div>
                <input
                  type="text"
                  required
                  maxLength={48}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Meridian AI"
                  className="w-full h-11 px-3.5 rounded-xl bg-[#F8F9FA] border border-[#E2E4EA] text-sm text-[#0B0D12] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#0B0D12] focus:bg-white transition"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-[#374151]">Symbol</label>
                  <span className="text-[11px] font-mono text-[#8A909E]">{symbol.length}/16</span>
                </div>
                <input
                  type="text"
                  required
                  maxLength={16}
                  value={symbol}
                  onChange={(e) => setSymbol(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
                  placeholder="MERIDIANAI"
                  className="w-full h-11 px-3.5 rounded-xl bg-[#F8F9FA] border border-[#E2E4EA] text-sm font-mono text-[#0B0D12] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#0B0D12] focus:bg-white transition"
                />
              </div>
            </div>

            {/* Image Drag & Drop / Upload / Paste */}
            <div>
              <label className="block text-xs font-semibold text-[#374151] mb-1.5">Token image</label>
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const f = e.dataTransfer.files?.[0];
                  if (f) handleFile(f);
                }}
                className="rounded-2xl border border-dashed border-[#D1D5DB] hover:border-[#0B0D12] bg-[#F8F9FA] p-4 flex flex-col sm:flex-row items-center gap-4 transition"
              >
                <div className="w-16 h-16 rounded-2xl bg-white border border-[#E6E7EC] flex items-center justify-center overflow-hidden shrink-0">
                  {imageURI ? (
                    <img src={imageURI} alt="Preview" className="w-full h-full object-cover" />
                  ) : (
                    <Upload className="w-5 h-5 text-[#8A909E]" />
                  )}
                </div>
                <div className="flex-1 text-center sm:text-left">
                  <div className="text-xs font-semibold text-[#0B0D12]">Image</div>
                  <div className="text-[11px] text-[#6B7280] mt-0.5">
                    PNG, JPEG, WebP or GIF, up to 2 MB. Square looks best.
                  </div>
                  <div className="mt-2.5 flex flex-wrap items-center justify-center sm:justify-start gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleFile(e.target.files?.[0] ?? null)}
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-3.5 py-1.5 rounded-full bg-white border border-[#E2E4EA] hover:border-[#0B0D12] text-xs font-semibold text-[#0B0D12] transition"
                    >
                      {imageUploading ? "Processing..." : "Choose image"}
                    </button>
                    <span className="text-[11px] text-[#8A909E]">or drop or paste it here</span>
                    {imageURI && (
                      <button
                        type="button"
                        onClick={() => setImageURI("")}
                        className="inline-flex items-center gap-1 text-[11px] text-red-600 hover:underline ml-1"
                      >
                        <X className="w-3 h-3" /> Clear
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Description */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-[#374151]">Description</label>
                <span className="text-[11px] font-mono text-[#8A909E]">{description.length}/600</span>
              </div>
              <textarea
                rows={3}
                maxLength={600}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="What is this, and why should anyone hold it?"
                className="w-full p-3.5 rounded-xl bg-[#F8F9FA] border border-[#E2E4EA] text-sm text-[#0B0D12] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#0B0D12] focus:bg-white transition resize-none"
              />
              <p className="text-[11px] text-[#8A909E] mt-1">A sentence or two. Links go in their own fields below.</p>
            </div>

            {/* Links (optional) */}
            <div className="space-y-2.5">
              <div className="text-xs font-semibold text-[#374151]">Links (optional)</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[
                  ["Website", website, setWebsite],
                  ["Twitter / X", twitter, setTwitter],
                  ["Telegram", telegram, setTelegram],
                  ["Discord", discord, setDiscord],
                ].map(([label, val, setter]) => (
                  <div key={label as string}>
                    <label className="block text-[11px] font-medium text-[#6B7280] mb-1">{label as string}</label>
                    <input
                      type="url"
                      value={val as string}
                      onChange={(e) => (setter as (v: string) => void)(e.target.value)}
                      placeholder="https://"
                      className="w-full h-9 px-3 rounded-xl bg-[#F8F9FA] border border-[#E2E4EA] text-xs text-[#0B0D12] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#0B0D12] focus:bg-white transition"
                    />
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-[#8A909E]">Kept on the token and shown on its market page.</p>
            </div>
          </section>

          {/* STEP 2: THE MARKET */}
          <section className="banknote-card p-6 sm:p-7 space-y-5">
            <div className="flex items-center gap-3 pb-3 border-b border-[#DCE8E1]">
              <span className="w-7 h-7 bg-[#0B3B2C] text-[#F2F6F3] text-xs font-mono font-bold inline-flex items-center justify-center">
                2
              </span>
              <div>
                <h2 className="font-serif text-2xl text-[#0B3B2C] leading-tight">Paired with</h2>
                <p className="text-xs text-[#4C6B5E] mt-0.5">
                  The asset your token trades against. Fees are paid in it too.
                </p>
              </div>
            </div>

            {/* Uniswap V4 Only Banner */}
            <div className="p-3.5 border border-[#059669]/35 bg-[#ECFDF5] flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-mono font-bold uppercase tracking-[0.08em] text-[#0B0D12]">
                  Uniswap V4 · Native ETH (0x0), USDC &amp; xStocks
                </div>
                <p className="text-[11px] text-[#4C6B5E] mt-0.5">
                  Direct PoolManager.unlock() single-sided LP &amp; MeridianV4Hook dynamic anti-snipe fees.
                </p>
              </div>
              <span className="text-[10px] font-mono px-2 py-0.5 bg-[#0B0D12] text-[#10B981]">
                V4 LIVE
              </span>
            </div>

            {/* V2 Engraved Category Cards (Tokens / Stocks / All) */}
            <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
              {(
                [
                  {
                    key: "crypto" as const,
                    label: "Tokens",
                    sub: "ETH, USDC & Ink",
                    icon: (act: boolean) => <EngravedCoinsIcon active={act} />,
                  },
                  {
                    key: "stock" as const,
                    label: "Stocks",
                    sub: `${stockCount} xStocks`,
                    icon: (act: boolean) => <EngravedTempleIcon active={act} />,
                  },
                  {
                    key: "all" as const,
                    label: "All Pairs",
                    sub: `${anchors.length} Ink markets`,
                    icon: (act: boolean) => <EngravedBullIcon active={act} />,
                  },
                ]
              ).map((cat) => {
                const active = marketTab === cat.key;
                return (
                  <button
                    key={cat.key}
                    type="button"
                    onClick={() => setMarketTab(cat.key)}
                    className={`relative overflow-hidden p-3.5 sm:p-4 border text-left transition ${
                      active
                        ? "border-[#0F6B4E] bg-[#E7F5EE] shadow-[inset_0_0_0_1px_rgba(15,107,78,0.2)]"
                        : "border-[#D2DFD7] bg-[#F7FAF8] hover:border-[#8EB3A0] hover:bg-white"
                    }`}
                  >
                    {active && (
                      <div className="pointer-events-none absolute inset-0 meridian-guilloche-bg opacity-65" />
                    )}
                    <div className="relative z-10 flex flex-col justify-between gap-2.5">
                      <div className="flex items-start justify-between">
                        {cat.icon(active)}
                        {active && (
                          <span className="text-[#0F6B4E] text-xs font-serif">✦</span>
                        )}
                      </div>
                      <div>
                        <div className="text-sm font-semibold text-[#0B3B2C] leading-tight">
                          {cat.label}
                        </div>
                        <div className="text-[10px] font-mono text-[#4C6B5E] mt-0.5">
                          {cat.sub}
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Recommended Base Anchors */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono uppercase tracking-[0.16em] text-[#4C6B5E]">
                  BASE · RECOMMENDED
                </span>
                <div className="relative w-48 sm:w-56">
                  <Search className="w-3.5 h-3.5 text-[#5D7B6F] absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={stockSearch}
                    onChange={(e) => setStockSearch(e.target.value)}
                    placeholder="Search symbol..."
                    className="w-full h-8 pl-8 pr-2.5 bg-[#F2F6F3] border border-[#CDDBD3] text-[11px] text-[#0B241C] placeholder:text-[#7A968A] focus:outline-none focus:border-[#0B3B2C] focus:bg-white"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {RECOMMENDED_ANCHORS.map((rec) => {
                  const active = anchorSymbol === rec.symbol;
                  const meta = anchors.find((a) => a.symbol === rec.symbol);
                  return (
                    <button
                      key={rec.symbol}
                      type="button"
                      onClick={() => setAnchorSymbol(rec.symbol)}
                      className={`p-3 border text-left transition ${
                        active
                          ? "bg-[#E7F5EE] border-[#0F6B4E] shadow-[inset_0_0_0_1px_rgba(15,107,78,0.2)]"
                          : "bg-[#F7FAF8] border-[#D2DFD7] hover:border-[#8EB3A0] hover:bg-white"
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1.5">
                        <StockBadge symbol={rec.symbol} size="sm" />
                        <span className="text-[11px] font-mono text-[#4C6B5E]">
                          {meta ? formatUsd(meta.priceUsd) : ""}
                        </span>
                      </div>
                      <div className="text-xs font-bold text-[#0B3B2C]">{getPairTicker(rec.symbol)}</div>
                      <div className="text-[10.5px] text-[#4C6B5E] mt-0.5 leading-snug line-clamp-2">{rec.note}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* All Official Ink Pairs Grid */}
            <div className="space-y-2.5">
              <div className="text-[10px] font-mono uppercase tracking-[0.16em] text-[#4C6B5E]">
                INK MAINNET PAIRS ({filteredAnchors.length})
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-60 overflow-y-auto pr-1">
                {filteredAnchors.map((a) => {
                  const active = a.symbol === anchorSymbol;
                  const tick = a.xSymbol ?? getPairTicker(a.symbol);
                  return (
                    <button
                      key={a.symbol}
                      type="button"
                      onClick={() => setAnchorSymbol(a.symbol)}
                      className={`flex items-center justify-between px-3 py-2 border text-left transition ${
                        active
                          ? "bg-[#E7F5EE] border-[#0F6B4E] text-[#0B3B2C]"
                          : "bg-[#F7FAF8] border-[#D2DFD7] hover:border-[#8EB3A0] hover:bg-white"
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <StockBadge symbol={a.symbol} size="xs" />
                        <span className="truncate">
                          <span className="block text-xs font-bold text-[#0B3B2C] leading-tight">{tick}</span>
                          <span className="block text-[10px] text-[#4C6B5E] truncate">{a.name.replace(" xStock", "")}</span>
                        </span>
                      </span>
                      <span className="text-[11px] font-mono text-[#4C6B5E] shrink-0">
                        ${a.priceUsd >= 10 ? Math.round(a.priceUsd).toLocaleString() : a.priceUsd}
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-[#5B786C]">
                What people buy it with. Fees and holder rewards are paid directly in {pairTicker}.
              </p>
            </div>

            {/* Supply */}
            <div className="pt-3 border-t border-[#F0F1F4] space-y-2.5">
              <label className="block text-xs font-semibold text-[#374151]">Supply</label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={supplyInput}
                  onChange={(e) => handleSupplyChange(e.target.value)}
                  placeholder="1,000,000,000"
                  className="flex-1 h-11 px-3.5 rounded-xl bg-[#F8F9FA] border border-[#E2E4EA] text-sm font-mono text-[#0B0D12] focus:outline-none focus:border-[#0B0D12] focus:bg-white transition"
                />
                <div className="inline-flex items-center gap-1.5">
                  {SUPPLY_PRESETS.map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => selectSupplyPreset(p.value)}
                      className={`h-11 px-3.5 rounded-xl text-xs font-mono font-semibold border transition ${
                        supplyNum === p.value
                          ? "bg-[#0B0D12] text-white border-[#0B0D12]"
                          : "bg-white border-[#E2E4EA] text-[#374151] hover:border-[#0B0D12]"
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
              <p className="text-[11px] text-[#8A909E]">Whole coins, one billion (1B) to one quadrillion (1Q).</p>
            </div>

            <div className="pt-3 border-t border-[#F0F1F4] space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-semibold text-[#374151]">Opening Market Cap</label>
                <span className="text-[11px] font-mono text-emerald-700 font-semibold">
                  ${openingMcapUsd.toLocaleString()} FDV
                </span>
              </div>
              <div className="grid grid-cols-4 gap-2">
                {[4000, 10000, 25000, 50000].map((mcap) => (
                  <button
                    key={mcap}
                    type="button"
                    onClick={() => setOpeningMcapUsd(mcap)}
                    className={`h-10 rounded-xl text-xs font-mono font-semibold border transition ${
                      openingMcapUsd === mcap
                        ? "bg-[#0B0D12] text-white border-[#0B0D12]"
                        : "bg-white border-[#E2E4EA] text-[#374151] hover:border-[#0B0D12]"
                    }`}
                  >
                    ${mcap / 1000}K
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-[#8A909E]">
                Single-sided Uniswap V4 curve auto-aligned to your chosen opening market cap (0 upfront LP required).
              </p>
            </div>
          </section>

          {/* STEP 3: FEES */}
          <section className="banknote-card p-6 sm:p-7 space-y-5">
            <div className="flex items-center gap-3 pb-3 border-b border-[#DCE8E1]">
              <span className="w-7 h-7 bg-[#0B3B2C] text-[#F2F6F3] text-xs font-mono font-bold inline-flex items-center justify-center">
                3
              </span>
              <div>
                <h2 className="font-serif text-2xl text-[#0B3B2C] leading-tight">Fees &amp; Split</h2>
                <p className="text-xs text-[#4C6B5E] mt-0.5">
                  60% of every fee ({recipientPct}% of trade) follows this split. 40% ({protocolPct}%) goes to the protocol.
                </p>
              </div>
            </div>

            {/* Live $1,000 Traded Ledger Bar */}
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 py-2.5 px-3.5 bg-[#F2F6F3] border border-[#CDDBD3] text-xs font-mono text-[#3D5A4E]">
              <span>
                On <strong className="text-[#0B3B2C]">$1,000</strong> traded
              </span>
              <span>
                Creator <strong className="text-[#0F6B4E]">${(1000 * (Number(recipientPct) / 100)).toFixed(2)}</strong>
              </span>
              <span>
                Protocol <strong className="text-[#0B3B2C]">${(1000 * (Number(protocolPct) / 100)).toFixed(2)}</strong>
              </span>
            </div>

            <div className="space-y-2.5">
              <label className="block text-[10px] font-mono uppercase tracking-[0.16em] text-[#4C6B5E]">
                Who earns them
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(
                  [
                    {
                      key: "you" as const,
                      title: "To me",
                      desc: "Your side of every fee goes directly to your wallet.",
                      icon: (act: boolean) => <EngravedHandCoinIcon active={act} />,
                    },
                    {
                      key: "holders" as const,
                      title: "Buyback and burn",
                      desc: "Deflationary token burns & holder rewards on every cycle.",
                      icon: (act: boolean) => <EngravedBurnFlameIcon active={act} />,
                    },
                    {
                      key: "split" as const,
                      title: "Holder / Split",
                      desc: "Split fees across two to four custom recipient wallets.",
                      icon: (act: boolean) => <EngravedLaurelCoinsIcon active={act} />,
                    },
                    {
                      key: "other" as const,
                      title: "Custom",
                      desc: "Route your creator share to a team wallet, DAO, or multisig.",
                      icon: (act: boolean) => <EngravedCompassPieIcon active={act} />,
                    },
                  ]
                ).map((item) => {
                  const active = feeRoute === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => setFeeRoute(item.key)}
                      className={`relative overflow-hidden p-4 border text-left transition ${
                        active
                          ? "bg-[#E7F5EE] border-[#0F6B4E] shadow-[inset_0_0_0_1px_rgba(15,107,78,0.2)]"
                          : "bg-[#F7FAF8] border-[#D2DFD7] hover:border-[#8EB3A0] hover:bg-white"
                      }`}
                    >
                      {active && (
                        <div className="pointer-events-none absolute inset-0 meridian-guilloche-bg opacity-60" />
                      )}
                      <div className="relative z-10 space-y-2.5">
                        <div className="flex items-start justify-between">
                          {item.icon(active)}
                          {active && <Check className="w-4 h-4 text-[#0F6B4E]" />}
                        </div>
                        <div>
                          <div className="text-sm font-semibold text-[#0B3B2C]">{item.title}</div>
                          <div className="text-[11.5px] text-[#4C6B5E] mt-1 leading-relaxed">{item.desc}</div>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Social Account Fee Routing Card (X, Kick, Twitch, GitHub) */}
              <button
                type="button"
                onClick={() => setFeeRoute("social")}
                className={`w-full relative overflow-hidden p-4 border text-left transition ${
                  feeRoute === "social"
                    ? "bg-[#F0FDF7] border-[#059669] shadow-[inset_0_0_0_1px_rgba(5,150,105,0.2)]"
                    : "bg-white border-[#E5E7EB] hover:border-[#0B0D12]/40 hover:bg-[#FAFAFB]"
                }`}
              >
                <div className="relative z-10 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {/* Overlapping crisp platform badges: X, Kick, Twitch, GitHub */}
                    <div className="flex items-center -space-x-1.5 shrink-0">
                      <span className="w-7 h-7 rounded-full bg-[#0B0D12] text-white inline-flex items-center justify-center ring-2 ring-white">
                        <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-current">
                          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                        </svg>
                      </span>
                      <span className="w-7 h-7 rounded-full bg-[#53FC18] text-[#0B0D12] inline-flex items-center justify-center ring-2 ring-white font-black text-[11px]">
                        K
                      </span>
                      <span className="w-7 h-7 rounded-full bg-[#9146FF] text-white inline-flex items-center justify-center ring-2 ring-white">
                        <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-current">
                          <path d="M11.571 4.714h1.715v5.143H11.57zm4.715 0H18v5.143h-1.714zM6 0L1.714 4.286v15.428h5.143V24l4.286-4.286h3.428L22.286 12V0zm14.571 11.143l-3.428 3.428h-3.429l-3 3v-3H6.857V1.714h13.714Z" />
                        </svg>
                      </span>
                      <span className="w-7 h-7 rounded-full bg-[#181717] text-white inline-flex items-center justify-center ring-2 ring-white">
                        <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-current">
                          <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
                        </svg>
                      </span>
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-[#0B0D12]">Social Account</span>
                        <span className="text-[10px] font-mono uppercase tracking-[0.12em] px-1.5 py-0.5 bg-[#0B0D12] text-white">
                          X · Kick · Twitch · GitHub
                        </span>
                      </div>
                      <div className="text-[11.5px] text-[#525B6C] mt-0.5">
                        Route creator trading fees directly to an X, Kick, Twitch, or GitHub handle.
                      </div>
                    </div>
                  </div>
                  {feeRoute === "social" && <Check className="w-4 h-4 text-[#059669] shrink-0" />}
                </div>
              </button>

              {feeRoute === "social" && (
                <div className="p-4 bg-[#FAFAFB] border border-[#E5E7EB] space-y-3.5">
                  <p className="text-xs text-[#525B6C]">
                    The selected account gets the full creator share (<strong className="text-[#0B0D12]">{recipientPct}%</strong> of each trade).
                  </p>

                  {/* Platform Switcher Tabs */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {SOCIAL_PLATFORMS.map((p) => {
                      const active = socialPlatform === p.id;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setSocialPlatform(p.id)}
                          className={`h-10 px-3 inline-flex items-center justify-center gap-2 border text-xs font-semibold transition ${
                            active
                              ? "bg-[#0B0D12] text-white border-[#0B0D12] shadow-xs"
                              : "bg-white text-[#374151] border-[#E5E7EB] hover:border-[#0B0D12]/40"
                          }`}
                        >
                          {p.id === "x" && (
                            <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-current">
                              <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                            </svg>
                          )}
                          {p.id === "kick" && (
                            <span className="w-4 h-4 rounded-xs bg-[#53FC18] text-[#0B0D12] inline-flex items-center justify-center font-black text-[10px]">
                              K
                            </span>
                          )}
                          {p.id === "twitch" && (
                            <svg viewBox="0 0 24 24" className={`w-3.5 h-3.5 fill-current ${active ? "text-[#C4B5FD]" : "text-[#9146FF]"}`}>
                              <path d="M11.571 4.714h1.715v5.143H11.57zm4.715 0H18v5.143h-1.714zM6 0L1.714 4.286v15.428h5.143V24l4.286-4.286h3.428L22.286 12V0zm14.571 11.143l-3.428 3.428h-3.429l-3 3v-3H6.857V1.714h13.714Z" />
                            </svg>
                          )}
                          {p.id === "github" && (
                            <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-current">
                              <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
                            </svg>
                          )}
                          <span>{p.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Username Input */}
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-semibold text-[#0B0D12]">
                        {activeSocialMeta.label} username
                      </label>
                      {cleanSocialHandle && (
                        <a
                          href={activeSocialMeta.profileUrl(cleanSocialHandle)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-mono text-[#059669] hover:underline"
                        >
                          Check @{cleanSocialHandle}
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                    <input
                      type="text"
                      value={socialHandle}
                      onChange={(e) => setSocialHandle(e.target.value.replace(/\s+/g, ""))}
                      placeholder={activeSocialMeta.placeholder}
                      className="w-full h-10 px-3.5 bg-white border border-[#E5E7EB] text-sm font-mono text-[#0B0D12] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#0B0D12]"
                    />
                    <p className="text-[11px] text-[#64748B] mt-1.5">
                      Enter a {activeSocialMeta.label} username to link creator fee claims.
                    </p>
                  </div>

                  {/* 72h Social Claims Window Info */}
                  <div className="flex items-start gap-2 pt-2 border-t border-[#E5E7EB] text-[11px] text-[#525B6C] leading-relaxed">
                    <Shield className="w-3.5 h-3.5 text-[#059669] shrink-0 mt-0.5" />
                    <span>
                      The recipient has <strong className="text-[#0B0D12]">72 hours</strong> to verify their{" "}
                      {activeSocialMeta.label} account and register a payout wallet via{" "}
                      <Link to="/claims" className="text-[#059669] font-semibold hover:underline">
                        MERIDIAN Social Claims
                      </Link>
                      . After that, unclaimed fees route to holders/burn.
                    </span>
                  </div>
                </div>
              )}

              {feeRoute === "other" && (
                <div className="pt-2">
                  <label className="block text-[11px] font-semibold text-[#374151] mb-1">Recipient wallet (0x...)</label>
                  <input
                    type="text"
                    value={otherWallet}
                    onChange={(e) => setOtherWallet(e.target.value)}
                    placeholder="0x..."
                    className="w-full h-10 px-3.5 rounded-xl bg-[#F8F9FA] border border-[#E2E4EA] text-xs font-mono text-[#0B0D12] focus:outline-none focus:border-[#0B0D12] focus:bg-white"
                  />
                </div>
              )}

              {feeRoute === "split" && (
                <div className="pt-2 space-y-2">
                  {splits.map((s, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="text"
                        value={s.addr}
                        onChange={(e) =>
                          setSplits((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, addr: e.target.value } : row))
                          )
                        }
                        placeholder={`Recipient ${idx + 1} (0x...)`}
                        className="flex-1 h-9 px-3 rounded-xl bg-[#F8F9FA] border border-[#E2E4EA] text-xs font-mono text-[#0B0D12]"
                      />
                      <div className="relative w-20">
                        <input
                          type="number"
                          min="1"
                          max="99"
                          value={s.pct}
                          onChange={(e) =>
                            setSplits((prev) =>
                              prev.map((row, i) => (i === idx ? { ...row, pct: e.target.value } : row))
                            )
                          }
                          className="w-full h-9 pl-2.5 pr-6 rounded-xl bg-[#F8F9FA] border border-[#E2E4EA] text-xs font-mono text-[#0B0D12]"
                        />
                        <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] text-[#6B7280]">%</span>
                      </div>
                      {splits.length > 2 && (
                        <button
                          type="button"
                          onClick={() => setSplits((prev) => prev.filter((_, i) => i !== idx))}
                          className="p-2 rounded-lg text-[#8A909E] hover:text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                  {splits.length < 4 && (
                    <button
                      type="button"
                      onClick={() => setSplits((prev) => [...prev, { addr: "", pct: "0" }])}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add recipient (max 4)
                    </button>
                  )}
                </div>
              )}

              <p className="text-[11px] text-[#8A909E]">
                Locked for good: this fee route can never change and the fee can never be raised or lowered after deploy.
              </p>
            </div>

            {/* Fee per trade */}
            <div className="space-y-2.5 pt-2 border-t border-[#F0F1F4]">
              <label className="block text-xs font-semibold text-[#374151]">Fee per trade</label>
              <div className="grid grid-cols-5 gap-2">
                {FEE_TIERS.map((tier) => (
                  <button
                    key={tier}
                    type="button"
                    onClick={() => setFeePct(tier)}
                    className={`py-2.5 rounded-xl text-xs font-mono font-bold border transition ${
                      feePct === tier
                        ? "bg-[#0B0D12] text-white border-[#0B0D12]"
                        : "bg-white border-[#E2E4EA] text-[#374151] hover:border-[#0B0D12]"
                    }`}
                  >
                    {tier}%
                  </button>
                ))}
              </div>
              <dl className="rounded-2xl bg-[#F8F9FA] border border-[#ECEEF2] p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <dt className="text-[#6B7280] text-[11px]">Each trade</dt>
                  <dd className="font-semibold text-[#0B0D12] mt-0.5">
                    {recipientPct}% to{" "}
                    {feeRoute === "holders"
                      ? "holders/burn"
                      : feeRoute === "social"
                      ? cleanSocialHandle
                        ? `${activeSocialMeta.label} (@${cleanSocialHandle})`
                        : `${activeSocialMeta.label} creator`
                      : "recipients"}
                    , {protocolPct}% to MERIDIAN
                  </dd>
                </div>
                <div>
                  <dt className="text-[#6B7280] text-[11px]">Liquidity</dt>
                  <dd className="font-semibold text-[#0B0D12] mt-0.5">
                    100% of supply seeded &amp; locked for good
                  </dd>
                </div>
              </dl>
            </div>
          </section>

          {/* STEP 4: ANTI-SNIPE */}
          <section className="banknote-card p-6 sm:p-7 space-y-3">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <span className="w-7 h-7 bg-[#0B3B2C] text-[#F2F6F3] text-xs font-mono font-bold inline-flex items-center justify-center">
                  4
                </span>
                <div>
                  <h2 className="font-serif text-2xl text-[#0B3B2C] leading-tight">Anti-snipe</h2>
                  <span className="text-[11px] font-mono text-[#5B786C]">Optional</span>
                </div>
              </div>

              <div className="inline-flex p-0.5 border border-[#CDDBD3] bg-[#F2F6F3]">
                <button
                  type="button"
                  onClick={() => setAntiSnipe(false)}
                  className={`px-4 py-1.5 text-xs font-mono font-semibold transition ${
                    !antiSnipe ? "bg-white text-[#0B3B2C] border border-[#CDDBD3]" : "text-[#5B786C]"
                  }`}
                >
                  Off
                </button>
                <button
                  type="button"
                  onClick={() => setAntiSnipe(true)}
                  className={`px-4 py-1.5 text-xs font-mono font-semibold transition ${
                    antiSnipe ? "bg-[#0B3B2C] text-[#F2F6F3]" : "text-[#5B786C]"
                  }`}
                >
                  On
                </button>
              </div>
            </div>

            <p className="text-xs text-[#4C6B5E] leading-relaxed">
              Charge buys more just after launch: buys start at <strong className="text-[#0B3B2C]">25%</strong> and
              decay linearly down to your <strong className="text-[#0B3B2C]">{feePct}%</strong> trade fee over the
              first 60 seconds. Sales never pay it, and neither does your first buy.
            </p>
          </section>

          {/* STEP 5: FIRST BUY */}
          <section className="banknote-card p-6 sm:p-7 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <span className="w-7 h-7 bg-[#0B3B2C] text-[#F2F6F3] text-xs font-mono font-bold inline-flex items-center justify-center">
                  5
                </span>
                <div>
                  <h2 className="font-serif text-2xl text-[#0B3B2C] leading-tight">Dev buy</h2>
                  <span className="text-[11px] font-mono text-[#5B786C]">Optional · Atomic first buy</span>
                </div>
              </div>

              {selectedAnchorObj?.address && (
                <a
                  href={`https://explorer.inkonchain.com/token/${selectedAnchorObj.address}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline"
                >
                  {pairTicker} Contract <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>

            <div className="rounded-2xl bg-[#F8F9FA] border border-[#E6E7EC] p-4 space-y-2.5">
              <div className="flex items-center justify-between text-[11px] text-[#6B7280]">
                <span>Amount ({pairTicker})</span>
                {isConnected && (
                  <span className="font-mono">
                    Balance: <strong className="text-[#0B0D12]">{anchorBalance.toFixed(4)} {pairTicker}</strong>
                  </span>
                )}
              </div>
              <input
                type="number"
                min="0"
                step="any"
                value={initialBuy}
                onChange={(e) => setInitialBuy(e.target.value)}
                placeholder="0"
                className="w-full bg-transparent text-2xl font-bold font-mono text-[#0B0D12] focus:outline-none"
              />
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  {[
                    ["25%", 0.25],
                    ["50%", 0.5],
                    ["MAX", 1],
                  ].map(([lbl, pct]) => (
                    <button
                      key={lbl as string}
                      type="button"
                      onClick={() => setBuyPct(pct as number)}
                      className="px-2.5 py-0.5 rounded-md bg-white border border-[#E2E4EA] hover:border-[#0B0D12] text-[10px] font-semibold text-[#374151] transition"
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
            </div>

            <p className="text-xs text-[#525866] leading-relaxed">
              The whole supply starts in the pool, so this is how you start with some. It lands in the launch
              transaction itself — no bot gets in first — and reverts below the estimate less your slippage.
            </p>
          </section>
        </div>

        {/* Sticky Right Banknote Preview Card */}
        <aside aria-label="Preview" className="lg:col-span-4 lg:sticky lg:top-24 space-y-4">
          {/* Live Banknote Token Preview */}
          <BanknoteTokenPreviewCard
            symbol={symbol}
            name={name}
            imageURI={imageURI}
            openingMarketCapUsd={openingMarketCapUsd}
            anchorSymbol={anchorSymbol}
            feePct={feePct}
          />

          <div className="banknote-card p-5 space-y-4">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-xs">
              <div>
                <dt className="text-[#5B786C] text-[11px]">Supply</dt>
                <dd className="font-mono font-semibold text-[#0B3B2C] mt-0.5">{formatCompact(supplyNum)}</dd>
              </div>
              <div>
                <dt className="text-[#5B786C] text-[11px]">Paired with</dt>
                <dd className="font-mono font-semibold text-[#0B3B2C] mt-0.5">{pairTicker}</dd>
              </div>
              <div>
                <dt className="text-[#5B786C] text-[11px]">Swap fee</dt>
                <dd className="font-mono font-semibold text-[#0B3B2C] mt-0.5">{feePct}%</dd>
              </div>
              <div>
                <dt className="text-[#5B786C] text-[11px]">Anti-snipe</dt>
                <dd className={`font-mono font-semibold mt-0.5 ${antiSnipe ? "text-[#0F6B4E]" : "text-[#5B786C]"}`}>
                  {antiSnipe ? `On · 25%→${feePct}%` : "Off"}
                </dd>
              </div>
              <div>
                <dt className="text-[#5B786C] text-[11px]">Creator share</dt>
                <dd className="font-mono font-semibold text-[#0B3B2C] mt-0.5 truncate">{feeRouteSummary}</dd>
              </div>
              <div>
                <dt className="text-[#5B786C] text-[11px]">Launch fee</dt>
                <dd className="font-mono font-semibold text-[#0B3B2C] mt-0.5">0 {pairTicker}</dd>
              </div>
            </dl>

            <div className="pt-3 border-t border-[#DCE8E1] flex items-baseline justify-between gap-2">
              <span className="text-xs text-[#5B786C]">You send</span>
              <span className="font-serif text-2xl text-[#0B3B2C] tabular-nums">
                {firstBuyNum > 0 ? `${initialBuy} ${pairTicker}` : `0 ${pairTicker}`}
              </span>
            </div>

            {LAUNCHES_PAUSED ? (
              <button
                type="button"
                disabled
                className="w-full py-3.5 text-xs font-mono uppercase tracking-[0.14em] font-semibold bg-[#DCE8E1] text-[#5B786C] cursor-not-allowed flex items-center justify-center gap-2"
              >
                Launches paused · Coming soon
              </button>
            ) : isConnected ? (
              <button
                type="submit"
                disabled={submitting}
                className="w-full banknote-btn-primary py-3.5 text-xs font-mono uppercase tracking-[0.14em] font-semibold disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                {submitting ? "Launching on Ink..." : `Launch $${symbol || "TOKEN"} on Ink`}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowConnectModal(true)}
                className="w-full banknote-btn-primary py-3.5 text-xs font-mono uppercase tracking-[0.14em] font-semibold"
              >
                Connect wallet
              </button>
            )}

            {statusMsg && (
              <div className="text-xs text-[#0F5C43] bg-[#E7F5EE] border border-[#B7CEC2] px-3 py-2">
                {statusMsg}
              </div>
            )}
            {error && (
              <div className="text-xs text-red-700 bg-red-50 border border-red-200 px-3 py-2 break-words">
                {error}
              </div>
            )}

            <div className="flex items-start gap-2 text-[11px] text-[#5B786C] pt-1">
              <Shield className="w-3.5 h-3.5 text-[#0F6B4E] shrink-0 mt-0.5" />
              <span>Free to launch · plain ERC-20, 100% locked V4 liquidity, no owner or tax.</span>
            </div>
          </div>
        </aside>
      </form>
    </main>
  );
}
