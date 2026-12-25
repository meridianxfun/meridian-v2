import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { formatEther, parseEther, type Address } from "viem";
import { ExternalLink, Loader2 } from "lucide-react";
import { useWallet } from "../context/WalletContext";
import { useLanguage } from "../context/LanguageContext";
import { useLaunchpadData, useDeployment } from "../hooks/useLaunchpadData";
import { MERIDIAN_STAKING_ABI } from "../config/abis";
import { formatUsd, shortAddr } from "../components/Brand";
import { InkAddress } from "../components/InkAddress";

const MRDN_ADDRESS = "0xe7d95AF2A587407fCEfc732c8755c3A693bf37E6" as Address;
const WETH_ADDRESS = "0x4200000000000000000000000000000000000006" as Address;
const STAKING_FALLBACK = "0xc2842f9e1a65c846cdb362d55fdb2e65a100577a" as Address;
const STAKED_TOPIC0 = "0x9e71bc8eea02a63969f509818f2dafb9254532904319f9dbda79b67bd34a5f3d";

interface ActiveStakerRow {
  address: Address;
  staked: number;
  pendingWeth: number;
  pendingMrdn: number;
}

const WETH_DEPOSIT_ABI = [
  {
    type: "function",
    name: "deposit",
    stateMutability: "payable",
    inputs: [],
    outputs: [],
  },
] as const;

const ERC20_MIN_ABI = [
  {
    type: "function",
    name: "balanceOf",
    stateMutability: "view",
    inputs: [{ name: "a", type: "address" }],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "allowance",
    stateMutability: "view",
    inputs: [
      { name: "owner", type: "address" },
      { name: "spender", type: "address" },
    ],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "approve",
    stateMutability: "nonpayable",
    inputs: [
      { name: "spender", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [{ name: "", type: "bool" }],
  },
] as const;

function fmtWhole(n: number) {
  return Math.round(n).toLocaleString("en-US");
}

function fmtCompact(n: number) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return n > 0 && n < 1 ? n.toFixed(4) : Math.round(n).toLocaleString("en-US");
}

export function StakePage() {
  const {
    address,
    isConnected,
    publicClient,
    walletClient,
    chainId,
    selectedChainId,
    switchChain,
    setShowConnectModal,
  } = useWallet();
  const { t } = useLanguage();
  const { deployment } = useDeployment();
  const { tokens, anchors } = useLaunchpadData();

  const stakingAddr = (deployment?.meridianStaking || STAKING_FALLBACK) as Address;
  const mrdn = tokens.find((t) => t.address.toLowerCase() === MRDN_ADDRESS.toLowerCase());
  const ethAnchor = anchors.find((a) => a.symbol === "ETH" || a.symbol === "WETH");
  const mrdnPriceUsd = mrdn?.priceUsd || 0;
  const ethPriceUsd = ethAnchor?.priceUsd || 1560;
  const mrdnBurned = mrdn?.totalTokensBurned || 0;
  const mrdnSupply = mrdn?.totalSupply || 1_000_000_000;
  const mrdnBurnPct = mrdnSupply > 0 ? (mrdnBurned / mrdnSupply) * 100 : 0;

  const [mode, setMode] = useState<"stake" | "unstake">("stake");
  const [amount, setAmount] = useState("");
  const [totalStaked, setTotalStaked] = useState(0);
  const [stakerCount, setStakerCount] = useState(0);
  const [contractOwner, setContractOwner] = useState("");

  // WETH reward state
  const [totalRewardsWeth, setTotalRewardsWeth] = useState(0);
  const [dailyStreamWeth, setDailyStreamWeth] = useState(0);
  const [undistributedWeth, setUndistributedWeth] = useState(0);

  // $MRDN reward state
  const [totalRewardsMrdn, setTotalRewardsMrdn] = useState(0);
  const [dailyStreamMrdn, setDailyStreamMrdn] = useState(0);
  const [undistributedMrdn, setUndistributedMrdn] = useState(0);

  // Per-user state
  const [userStaked, setUserStaked] = useState(0);
  const [userWalletBal, setUserWalletBal] = useState(0);
  const [userPendingWeth, setUserPendingWeth] = useState(0);
  const [userPendingMrdn, setUserPendingMrdn] = useState(0);
  const [allowanceWei, setAllowanceWei] = useState<bigint>(0n);
  const [userEthBal, setUserEthBal] = useState(0);
  const [userWethBal, setUserWethBal] = useState(0);
  const [wethAllowanceWei, setWethAllowanceWei] = useState<bigint>(0n);

  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [showTopUp, setShowTopUp] = useState(false);
  const [rewardSource, setRewardSource] = useState<"ETH" | "WETH" | "MRDN">("ETH");
  const [rewardMode, setRewardMode] = useState<"instant" | "stream">("stream");
  const [streamDays, setStreamDays] = useState<number>(7);
  const [rewardAmt, setRewardAmt] = useState("");
  const [distBusy, setDistBusy] = useState(false);
  const [withdrawBusy, setWithdrawBusy] = useState<"WETH" | "MRDN" | null>(null);
  const [distMsg, setDistMsg] = useState<string | null>(null);
  const [distErr, setDistErr] = useState<string | null>(null);
  const [activeStakers, setActiveStakers] = useState<ActiveStakerRow[]>([]);
  const [loadingStakers, setLoadingStakers] = useState(true);

  const loadState = useCallback(async () => {
    try {
      const baseCalls = [
        { address: stakingAddr, abi: MERIDIAN_STAKING_ABI, functionName: "totalStaked" as const },
        {
          address: stakingAddr,
          abi: MERIDIAN_STAKING_ABI,
          functionName: "totalRewardsDistributed" as const,
        },
        { address: stakingAddr, abi: MERIDIAN_STAKING_ABI, functionName: "stakerCount" as const },
        { address: stakingAddr, abi: MERIDIAN_STAKING_ABI, functionName: "owner" as const },
        {
          address: stakingAddr,
          abi: MERIDIAN_STAKING_ABI,
          functionName: "undistributedRewards" as const,
        },
        { address: stakingAddr, abi: MERIDIAN_STAKING_ABI, functionName: "rewardRate" as const },
        { address: stakingAddr, abi: MERIDIAN_STAKING_ABI, functionName: "periodFinish" as const },
        {
          address: stakingAddr,
          abi: MERIDIAN_STAKING_ABI,
          functionName: "totalMrdnRewardsDistributed" as const,
        },
        {
          address: stakingAddr,
          abi: MERIDIAN_STAKING_ABI,
          functionName: "undistributedMrdnRewards" as const,
        },
        {
          address: stakingAddr,
          abi: MERIDIAN_STAKING_ABI,
          functionName: "mrdnRewardRate" as const,
        },
        {
          address: stakingAddr,
          abi: MERIDIAN_STAKING_ABI,
          functionName: "mrdnPeriodFinish" as const,
        },
      ];
      const userCalls = address
        ? [
            {
              address: stakingAddr,
              abi: MERIDIAN_STAKING_ABI,
              functionName: "stakedBalance" as const,
              args: [address] as const,
            },
            {
              address: stakingAddr,
              abi: MERIDIAN_STAKING_ABI,
              functionName: "pendingRewards" as const,
              args: [address] as const,
            },
            {
              address: stakingAddr,
              abi: MERIDIAN_STAKING_ABI,
              functionName: "pendingMrdnRewards" as const,
              args: [address] as const,
            },
            {
              address: MRDN_ADDRESS,
              abi: ERC20_MIN_ABI,
              functionName: "balanceOf" as const,
              args: [address] as const,
            },
            {
              address: MRDN_ADDRESS,
              abi: ERC20_MIN_ABI,
              functionName: "allowance" as const,
              args: [address, stakingAddr] as const,
            },
            {
              address: WETH_ADDRESS,
              abi: ERC20_MIN_ABI,
              functionName: "balanceOf" as const,
              args: [address] as const,
            },
            {
              address: WETH_ADDRESS,
              abi: ERC20_MIN_ABI,
              functionName: "allowance" as const,
              args: [address, stakingAddr] as const,
            },
          ]
        : [];

      const [res, ethWei] = await Promise.all([
        publicClient.multicall({
          contracts: [...baseCalls, ...userCalls] as any,
          multicallAddress: "0xcA11bde05977b3631167028862bE2a173976CA11",
          allowFailure: true,
        }),
        address ? publicClient.getBalance({ address }).catch(() => 0n) : Promise.resolve(0n),
      ]);

      const nowSec = Math.floor(Date.now() / 1000);

      if (res[0]?.status === "success") setTotalStaked(Number(formatEther(res[0].result as bigint)));
      if (res[1]?.status === "success")
        setTotalRewardsWeth(Number(formatEther(res[1].result as bigint)));
      if (res[2]?.status === "success") setStakerCount(Number(res[2].result as bigint));
      if (res[3]?.status === "success") setContractOwner(String(res[3].result || ""));
      if (res[4]?.status === "success")
        setUndistributedWeth(Number(formatEther(res[4].result as bigint)));

      const rateWei = res[5]?.status === "success" ? (res[5].result as bigint) : 0n;
      const finishSec = res[6]?.status === "success" ? Number(res[6].result as bigint) : 0;
      setDailyStreamWeth(finishSec > nowSec ? Number(formatEther(rateWei * 86400n)) : 0);

      if (res[7]?.status === "success")
        setTotalRewardsMrdn(Number(formatEther(res[7].result as bigint)));
      if (res[8]?.status === "success")
        setUndistributedMrdn(Number(formatEther(res[8].result as bigint)));
      const mrdnRateWei = res[9]?.status === "success" ? (res[9].result as bigint) : 0n;
      const mrdnFinishSec = res[10]?.status === "success" ? Number(res[10].result as bigint) : 0;
      setDailyStreamMrdn(mrdnFinishSec > nowSec ? Number(formatEther(mrdnRateWei * 86400n)) : 0);

      if (address) {
        if (res[11]?.status === "success")
          setUserStaked(Number(formatEther(res[11].result as bigint)));
        if (res[12]?.status === "success")
          setUserPendingWeth(Number(formatEther(res[12].result as bigint)));
        if (res[13]?.status === "success")
          setUserPendingMrdn(Number(formatEther(res[13].result as bigint)));
        if (res[14]?.status === "success")
          setUserWalletBal(Number(formatEther(res[14].result as bigint)));
        if (res[15]?.status === "success") setAllowanceWei(res[15].result as bigint);
        if (res[16]?.status === "success")
          setUserWethBal(Number(formatEther(res[16].result as bigint)));
        if (res[17]?.status === "success") setWethAllowanceWei(res[17].result as bigint);
        setUserEthBal(Number(formatEther(ethWei)));
      } else {
        setUserStaked(0);
        setUserPendingWeth(0);
        setUserPendingMrdn(0);
        setUserWalletBal(0);
        setAllowanceWei(0n);
        setUserEthBal(0);
        setUserWethBal(0);
        setWethAllowanceWei(0n);
      }
    } catch {}
  }, [publicClient, stakingAddr, address]);

  const loadActiveStakers = useCallback(async () => {
    try {
      const seen = new Set<string>();
      let nextUrl: string | null =
        `https://explorer.inkonchain.com/api/v2/addresses/${stakingAddr}/logs`;
      for (let page = 0; page < 3 && nextUrl; page++) {
        const res = await fetch(nextUrl);
        if (!res.ok) break;
        const data: any = await res.json();
        for (const item of data?.items || []) {
          const t0 = String(item?.topics?.[0] || "").toLowerCase();
          const t1 = String(item?.topics?.[1] || "");
          if (t0 === STAKED_TOPIC0 && t1.length >= 42) {
            seen.add(("0x" + t1.slice(-40)).toLowerCase());
          }
        }
        const np = data?.next_page_params;
        if (np) {
          const qs = new URLSearchParams(
            Object.entries(np).map(([k, v]) => [k, String(v)])
          ).toString();
          nextUrl = `https://explorer.inkonchain.com/api/v2/addresses/${stakingAddr}/logs?${qs}`;
        } else {
          nextUrl = null;
        }
      }
      if (address) seen.add(address.toLowerCase());
      const addrs = Array.from(seen) as Address[];
      if (addrs.length === 0) {
        setActiveStakers([]);
        return;
      }
      const calls = addrs.flatMap((u) => [
        {
          address: stakingAddr,
          abi: MERIDIAN_STAKING_ABI,
          functionName: "stakedBalance" as const,
          args: [u] as const,
        },
        {
          address: stakingAddr,
          abi: MERIDIAN_STAKING_ABI,
          functionName: "pendingRewards" as const,
          args: [u] as const,
        },
        {
          address: stakingAddr,
          abi: MERIDIAN_STAKING_ABI,
          functionName: "pendingMrdnRewards" as const,
          args: [u] as const,
        },
      ]);
      const mc = await publicClient.multicall({
        contracts: calls as any,
        multicallAddress: "0xcA11bde05977b3631167028862bE2a173976CA11",
        allowFailure: true,
      });
      const rows: ActiveStakerRow[] = [];
      for (let i = 0; i < addrs.length; i++) {
        const b = mc[i * 3]?.status === "success" ? Number(formatEther(mc[i * 3].result as bigint)) : 0;
        const pw =
          mc[i * 3 + 1]?.status === "success" ? Number(formatEther(mc[i * 3 + 1].result as bigint)) : 0;
        const pm =
          mc[i * 3 + 2]?.status === "success" ? Number(formatEther(mc[i * 3 + 2].result as bigint)) : 0;
        if (b > 0.0001) {
          rows.push({ address: addrs[i], staked: b, pendingWeth: pw, pendingMrdn: pm });
        }
      }
      rows.sort((a, b) => b.staked - a.staked);
      setActiveStakers(rows);
    } catch {
    } finally {
      setLoadingStakers(false);
    }
  }, [publicClient, stakingAddr, address]);

  useEffect(() => {
    loadState();
    loadActiveStakers();
    const t = setInterval(() => {
      loadState();
      loadActiveStakers();
    }, 15_000);
    return () => clearInterval(t);
  }, [loadState, loadActiveStakers]);

  const setPct = (pct: number) => {
    const src = mode === "stake" ? userWalletBal : userStaked;
    if (src <= 0) {
      setAmount("");
      return;
    }
    const val = pct === 1 ? src : src * pct;
    setAmount(val.toFixed(4).replace(/\.?0+$/, ""));
  };

  const handleSubmit = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    if (!isConnected || !address) {
      setShowConnectModal(true);
      return;
    }
    const num = Number(amount);
    if (!Number.isFinite(num) || num <= 0) {
      setErrorMsg("Enter a valid $MRDN amount.");
      return;
    }
    setBusy(true);
    try {
      if (chainId !== selectedChainId) await switchChain(selectedChainId);
      if (!walletClient) throw new Error("Wallet client not ready");
      const wei = parseEther(amount);

      if (mode === "stake") {
        if (allowanceWei < wei) {
          setStatusMsg("Approving $MRDN…");
          const appHash = await walletClient.writeContract({
            address: MRDN_ADDRESS,
            abi: ERC20_MIN_ABI,
            functionName: "approve",
            args: [stakingAddr, wei],
            account: address,
            chain: walletClient.chain,
          });
          await publicClient.waitForTransactionReceipt({ hash: appHash });
        }
        setStatusMsg("Staking $MRDN…");
        const hash = await walletClient.writeContract({
          address: stakingAddr,
          abi: MERIDIAN_STAKING_ABI,
          functionName: "stake",
          args: [wei],
          account: address,
          chain: walletClient.chain,
        });
        await publicClient.waitForTransactionReceipt({ hash });
        setStatusMsg(`Staked ${fmtWhole(num)} $MRDN.`);
      } else {
        setStatusMsg("Unstaking $MRDN…");
        const hash = await walletClient.writeContract({
          address: stakingAddr,
          abi: MERIDIAN_STAKING_ABI,
          functionName: "unstake",
          args: [wei],
          account: address,
          chain: walletClient.chain,
        });
        await publicClient.waitForTransactionReceipt({ hash });
        setStatusMsg(`Unstaked ${fmtWhole(num)} $MRDN.`);
      }
      setAmount("");
      await loadState();
    } catch (e: any) {
      setErrorMsg(e?.shortMessage || e?.message || "Transaction failed");
    } finally {
      setBusy(false);
    }
  };

  const handleClaim = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    if (!isConnected || !address || !walletClient) return;
    setBusy(true);
    try {
      if (chainId !== selectedChainId) await switchChain(selectedChainId);
      setStatusMsg("Claiming WETH + $MRDN rewards…");
      const hash = await walletClient.writeContract({
        address: stakingAddr,
        abi: MERIDIAN_STAKING_ABI,
        functionName: "claim",
        args: [],
        account: address,
        chain: walletClient.chain,
      });
      await publicClient.waitForTransactionReceipt({ hash });
      setStatusMsg("Claimed all rewards to your wallet.");
      await loadState();
    } catch (e: any) {
      setErrorMsg(e?.shortMessage || e?.message || "Claim failed");
    } finally {
      setBusy(false);
    }
  };

  const handleDistribute = async () => {
    setDistErr(null);
    setDistMsg(null);
    if (!isConnected || !address) {
      setShowConnectModal(true);
      return;
    }
    if (rewardMode === "instant" && totalStaked <= 0) {
      setDistErr("At least 1 staker is required for instant mode (use Stream before first staker).");
      return;
    }
    const num = Number(rewardAmt);
    if (!Number.isFinite(num) || num <= 0) {
      setDistErr(`Enter a valid ${rewardSource === "MRDN" ? "$MRDN" : rewardSource} amount.`);
      return;
    }
    setDistBusy(true);
    try {
      if (chainId !== selectedChainId) await switchChain(selectedChainId);
      if (!walletClient) throw new Error("Wallet client not ready");
      const wei = parseEther(rewardAmt);

      if (rewardSource === "MRDN") {
        if (allowanceWei < wei) {
          setDistMsg("Approving $MRDN…");
          const appHash = await walletClient.writeContract({
            address: MRDN_ADDRESS,
            abi: ERC20_MIN_ABI,
            functionName: "approve",
            args: [stakingAddr, wei],
            account: address,
            chain: walletClient.chain,
          });
          await publicClient.waitForTransactionReceipt({ hash: appHash });
        }
        if (rewardMode === "instant") {
          setDistMsg("Distributing instant $MRDN…");
          const hash = await walletClient.writeContract({
            address: stakingAddr,
            abi: MERIDIAN_STAKING_ABI,
            functionName: "distributeMrdnRewards",
            args: [wei],
            account: address,
            chain: walletClient.chain,
          });
          await publicClient.waitForTransactionReceipt({ hash });
          setDistMsg(`Distributed ${fmtWhole(num)} $MRDN instantly.`);
        } else {
          setDistMsg(`Funding ${streamDays}d $MRDN stream…`);
          const hash = await walletClient.writeContract({
            address: stakingAddr,
            abi: MERIDIAN_STAKING_ABI,
            functionName: "fundMrdnRewardStream",
            args: [wei, BigInt(streamDays * 86400)],
            account: address,
            chain: walletClient.chain,
          });
          await publicClient.waitForTransactionReceipt({ hash });
          setDistMsg(`Streaming ${fmtWhole(num)} $MRDN over ${streamDays} days.`);
        }
      } else {
        if (rewardSource === "ETH") {
          setDistMsg("Wrapping ETH → WETH…");
          const wrapHash = await walletClient.writeContract({
            address: WETH_ADDRESS,
            abi: WETH_DEPOSIT_ABI,
            functionName: "deposit",
            args: [],
            value: wei,
            account: address,
            chain: walletClient.chain,
          });
          await publicClient.waitForTransactionReceipt({ hash: wrapHash });
        }

        if (wethAllowanceWei < wei) {
          setDistMsg("Approving WETH…");
          const appHash = await walletClient.writeContract({
            address: WETH_ADDRESS,
            abi: ERC20_MIN_ABI,
            functionName: "approve",
            args: [stakingAddr, wei],
            account: address,
            chain: walletClient.chain,
          });
          await publicClient.waitForTransactionReceipt({ hash: appHash });
        }

        if (rewardMode === "instant") {
          setDistMsg("Distributing instant WETH…");
          const hash = await walletClient.writeContract({
            address: stakingAddr,
            abi: MERIDIAN_STAKING_ABI,
            functionName: "distributeRewards",
            args: [wei],
            account: address,
            chain: walletClient.chain,
          });
          await publicClient.waitForTransactionReceipt({ hash });
          setDistMsg(`Distributed ${num.toFixed(4)} WETH instantly.`);
        } else {
          setDistMsg(`Funding ${streamDays}d WETH stream…`);
          const hash = await walletClient.writeContract({
            address: stakingAddr,
            abi: MERIDIAN_STAKING_ABI,
            functionName: "fundRewardStream",
            args: [wei, BigInt(streamDays * 86400)],
            account: address,
            chain: walletClient.chain,
          });
          await publicClient.waitForTransactionReceipt({ hash });
          setDistMsg(`Streaming ${num.toFixed(4)} WETH over ${streamDays} days.`);
        }
      }
      setRewardAmt("");
      await loadState();
    } catch (e: any) {
      setDistErr(e?.shortMessage || e?.message || "Distribution failed");
    } finally {
      setDistBusy(false);
    }
  };

  const handleWithdrawUndistributed = async (asset: "WETH" | "MRDN") => {
    setDistErr(null);
    setDistMsg(null);
    if (!isConnected || !address || !walletClient) return;
    setWithdrawBusy(asset);
    try {
      if (chainId !== selectedChainId) await switchChain(selectedChainId);
      setDistMsg(`Withdrawing un-distributed ${asset === "MRDN" ? "$MRDN" : "WETH"}…`);
      const hash = await walletClient.writeContract({
        address: stakingAddr,
        abi: MERIDIAN_STAKING_ABI,
        functionName:
          asset === "MRDN" ? "withdrawUndistributedMrdnRewards" : "withdrawUndistributedRewards",
        args: [address, 0n],
        account: address,
        chain: walletClient.chain,
      });
      await publicClient.waitForTransactionReceipt({ hash });
      setDistMsg(
        asset === "MRDN"
          ? `Withdrew ${fmtWhole(undistributedMrdn)} $MRDN back to your wallet.`
          : `Withdrew ${undistributedWeth.toFixed(5)} WETH back to your wallet.`
      );
      await loadState();
    } catch (e: any) {
      setDistErr(e?.shortMessage || e?.message || "Withdraw failed");
    } finally {
      setWithdrawBusy(null);
    }
  };

  const isOwner = Boolean(
    address && contractOwner && address.toLowerCase() === contractOwner.toLowerCase()
  );
  const isDev = Boolean(
    isOwner ||
      (address &&
        [
          "0xdbd24cdedc947b820b23ac47bd7b66a81c2bf171",
          "0xe4b16f03f5bbebbffe1a56ab4f38dfc3ece3370a",
        ].includes(address.toLowerCase()))
  );
  const totalStakedUsd = totalStaked * mrdnPriceUsd;
  const totalPoolWeth = totalRewardsWeth + undistributedWeth;
  const totalPoolMrdn = totalRewardsMrdn + undistributedMrdn;
  const totalRewardsUsd = totalPoolWeth * ethPriceUsd + totalPoolMrdn * mrdnPriceUsd;
  const userSharePct = totalStaked > 0 ? (userStaked / totalStaked) * 100 : 0;
  const hasAnyPending = userPendingWeth > 0 || userPendingMrdn > 0;

  return (
    <main className="w-full max-w-5xl mx-auto px-4 sm:px-6 pt-12 sm:pt-16 pb-20 space-y-8">
      {/* Yutori-style ultra-clean header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-2.5 max-w-xl">
          <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-[#0B0D12]">
            {t("Stake $MRDN", "质押 $MRDN")}
          </h1>
          <p className="text-sm sm:text-[15px] text-[#525866] leading-relaxed">
            {t(
              "The pool backs the MERIDIAN flywheel. It earns dual WETH & $MRDN rewards from Ink Uniswap V4 launches and a 3× Season 1 Points boost.",
              "质押池为 MERIDIAN 飞轮提供核心支撑，实时赚取 Ink Uniswap V4 协议 WETH + $MRDN 双重收益，并享第一季 3× 积分加成。"
            )}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <a
            href={`https://explorer.inkonchain.com/address/${stakingAddr}?tab=contract`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#D9DCE3] bg-white hover:border-[#0B0D12] text-xs font-mono text-[#525866] hover:text-[#0B0D12] transition"
          >
            CA {shortAddr(stakingAddr)}
            <ExternalLink className="w-3 h-3" />
          </a>
          <Link
            to={`/tokens/${MRDN_ADDRESS}`}
            className="inline-flex items-center px-3.5 py-1.5 border border-[#0B0D12] bg-[#0B0D12] text-white hover:bg-[#1F2430] text-xs font-semibold transition"
          >
            {t("Buy $MRDN", "购买 $MRDN")}
          </Link>
        </div>
      </div>

      {/* Unified 4-Column Architectural Stat Strip (Yutori hairline grid) */}
      <dl className="grid grid-cols-2 lg:grid-cols-4 border border-[#E2E4EA] bg-white divide-y lg:divide-y-0 divide-x divide-[#E2E4EA]">
        <div className="p-5 sm:p-6">
          <dt className="text-xs text-[#6B7280]">{t("Pool", "质押池总量")}</dt>
          <dd className="mt-2.5 text-2xl sm:text-[28px] font-bold font-mono tracking-tight text-[#0B0D12]">
            {fmtWhole(totalStaked)}
          </dd>
          <dd className="mt-1.5 text-xs text-[#6B7280] font-mono">
            $MRDN · {formatUsd(totalStakedUsd)}
          </dd>
        </div>

        <div className="p-5 sm:p-6">
          <dt className="text-xs text-[#6B7280]">{t("Rewards to stakers", "质押者奖励")}</dt>
          <dd className="mt-2.5 text-2xl sm:text-[28px] font-bold font-mono tracking-tight text-[#0B0D12]">
            {formatUsd(totalRewardsUsd)}
          </dd>
          <dd className="mt-1.5 text-[11px] text-[#6B7280] font-mono leading-snug">
            {totalPoolWeth.toFixed(4)} WETH · {fmtCompact(totalPoolMrdn)} $MRDN
            {(dailyStreamWeth > 0 || dailyStreamMrdn > 0) && (
              <span className="block text-[#059669]">
                {t("streaming", "实时释放")}{" "}
                {[
                  dailyStreamWeth > 0 ? `${dailyStreamWeth.toFixed(4)} WETH/d` : "",
                  dailyStreamMrdn > 0 ? `${fmtCompact(dailyStreamMrdn)} $MRDN/d` : "",
                ]
                  .filter(Boolean)
                  .join(" + ")}
              </span>
            )}
          </dd>
        </div>

        <div className="p-5 sm:p-6">
          <dt className="text-xs text-[#6B7280]">{t("Burned forever", "永久销毁")}</dt>
          <dd className="mt-2.5 text-2xl sm:text-[28px] font-bold font-mono tracking-tight text-[#0B0D12]">
            {fmtWhole(mrdnBurned)}
          </dd>
          <dd className="mt-1.5 text-xs text-[#6B7280] font-mono">
            {mrdnBurnPct.toFixed(2)}% {t("$MRDN supply", "$MRDN 总量")}
          </dd>
        </div>

        <div className="p-5 sm:p-6">
          <dt className="text-xs text-[#6B7280]">{t("Stakers", "质押人数")}</dt>
          <dd className="mt-2.5 text-2xl sm:text-[28px] font-bold font-mono tracking-tight text-[#0B0D12]">
            {stakerCount}
          </dd>
          <dd className="mt-1.5 text-xs text-[#6B7280] font-mono">
            {t("3× Season 1 Points", "第一季 3× 积分加成")}
          </dd>
        </div>
      </dl>

      {/* Two-Column Architectural Panels (Yutori symmetry) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Left: Your stake */}
        <section className="border border-[#E2E4EA] bg-white p-6 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-medium text-[#6B7280]">{t("Your stake", "我的质押")}</h2>
            {isConnected && (
              <div className="flex items-center gap-4 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setMode("stake");
                    setAmount("");
                    setErrorMsg(null);
                  }}
                  className={`pb-0.5 font-semibold transition ${
                    mode === "stake"
                      ? "text-[#0B0D12] border-b border-[#0B0D12]"
                      : "text-[#6B7280] hover:text-[#0B0D12]"
                  }`}
                >
                  {t("Stake", "质押")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode("unstake");
                    setAmount("");
                    setErrorMsg(null);
                  }}
                  className={`pb-0.5 font-semibold transition ${
                    mode === "unstake"
                      ? "text-[#0B0D12] border-b border-[#0B0D12]"
                      : "text-[#6B7280] hover:text-[#0B0D12]"
                  }`}
                >
                  {t("Unstake", "赎回")}
                </button>
              </div>
            )}
          </div>

          {!isConnected ? (
            <div className="space-y-5 pt-1">
              <p className="text-sm text-[#525866]">{t("Connect a wallet to stake.", "连接钱包即可开始质押。")}</p>
              <button
                type="button"
                onClick={() => setShowConnectModal(true)}
                className="px-4 py-2 border border-[#D9DCE3] hover:border-[#0B0D12] bg-white text-xs font-semibold text-[#0B0D12] transition"
              >
                {t("Connect wallet", "连接钱包")}
              </button>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Position summary */}
              <div className="grid grid-cols-2 gap-4 pb-4 border-b border-[#ECEEF2]">
                <div>
                  <div className="text-[11px] text-[#6B7280]">{t("Staked", "已质押")} ({userSharePct.toFixed(2)}%)</div>
                  <div className="mt-1 text-xl font-bold font-mono text-[#0B0D12]">
                    {fmtWhole(userStaked)}
                  </div>
                  <div className="text-[11px] font-mono text-[#6B7280]">
                    {formatUsd(userStaked * mrdnPriceUsd)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[#6B7280]">{t("Claimable rewards", "待领取奖励")}</div>
                  <div className="mt-1 text-sm font-bold font-mono text-[#059669]">
                    {userPendingWeth.toFixed(5)} WETH
                  </div>
                  <div className="text-sm font-bold font-mono text-[#0B0D12]">
                    {fmtCompact(userPendingMrdn)} $MRDN
                  </div>
                  <button
                    type="button"
                    disabled={busy || !hasAnyPending}
                    onClick={handleClaim}
                    className="mt-1 text-[11px] font-semibold text-[#0B0D12] underline underline-offset-2 disabled:opacity-40"
                  >
                    {t("Claim all rewards", "一键领取全部奖励")}
                  </button>
                </div>
              </div>

              {/* Season 1 Points (3x Boost) live summary */}
              <div className="border border-[#E2E4EA] bg-[#FAFAF8] px-3.5 py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-[#6B7280]">
                    {t("Your Season 1 Points (3× Boost)", "你的第一季积分（3× 加成）")}
                  </div>
                  <div className="mt-0.5 text-base font-bold font-mono text-[#059669] tabular-nums">
                    {Math.round((userStaked / 1000) * 3 + userWalletBal / 1000).toLocaleString()} pts
                  </div>
                  <div className="text-[10px] font-mono text-[#6B7280] mt-0.5">
                    {t("Staked 3×:", "质押 3×:")} {Math.round((userStaked / 1000) * 3).toLocaleString()} ·{" "}
                    {t("Wallet 1×:", "持币 1×:")} {Math.round(userWalletBal / 1000).toLocaleString()}
                  </div>
                </div>
                <Link
                  to="/leaderboard"
                  className="shrink-0 px-3 py-1.5 border border-[#0B0D12] text-[11px] font-semibold text-[#0B0D12] hover:bg-[#0B0D12] hover:text-white transition"
                >
                  {t("Leaderboard →", "排行榜 →")}
                </Link>
              </div>

              {/* Input */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs text-[#6B7280]">
                  <span>{mode === "stake" ? t("Amount to stake", "质押数量") : t("Amount to unstake", "赎回数量")}</span>
                  <span className="font-mono">
                    {mode === "stake" ? t("Wallet", "钱包余额") : t("Staked", "已质押")}:{" "}
                    {fmtWhole(mode === "stake" ? userWalletBal : userStaked)} $MRDN
                  </span>
                </div>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-3.5 py-2.5 border border-[#D9DCE3] focus:border-[#0B0D12] focus:outline-none text-lg font-mono font-bold text-[#0B0D12] bg-[#FAFAF8]"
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
                      onClick={() => setPct(pct as number)}
                      className="px-2.5 py-1 border border-[#E2E4EA] hover:border-[#0B0D12] bg-white text-[11px] font-mono text-[#525866] hover:text-[#0B0D12] transition"
                    >
                      {lbl as string}
                    </button>
                  ))}
                </div>
              </div>

              {errorMsg && <div className="text-xs text-red-600">{errorMsg}</div>}
              {statusMsg && <div className="text-xs text-emerald-700">{statusMsg}</div>}

              <button
                type="button"
                disabled={busy}
                onClick={handleSubmit}
                className="w-full py-2.5 bg-[#0B0D12] hover:bg-[#1F2430] disabled:opacity-45 text-white text-xs font-semibold transition inline-flex items-center justify-center gap-2"
              >
                {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {mode === "stake" ? t("Stake $MRDN", "质押 $MRDN") : t("Unstake $MRDN", "赎回 $MRDN")}
              </button>
            </div>
          )}
        </section>

        {/* Right: Protocol fuel & dev-only reward controls */}
        <section className="border border-[#E2E4EA] bg-white p-6 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-medium text-[#6B7280]">{t("Protocol fuel", "协议飞轮机制")}</h2>
            {isDev && (
              <button
                type="button"
                onClick={() => setShowTopUp((v) => !v)}
                className="text-xs font-semibold text-[#0B0D12] underline underline-offset-2 hover:opacity-75 transition"
              >
                {showTopUp ? "Hide dev panel" : "Dev: Fund / manage rewards"}
              </button>
            )}
          </div>

          <p className="text-sm text-[#525866] leading-relaxed">
            {t(
              "Every MERIDIAN Uniswap V4 swap charges 1% fees: sell-side fees are permanently burned to 0x…dEaD, while protocol WETH and $MRDN rewards flow to stakers. Unstake anytime with zero lock-in.",
              "MERIDIAN 每笔 Uniswap V4 交易收取 1% 手续费：卖单费用永久打入黑洞 0x…dEaD 销毁，同时协议 WETH 与 $MRDN 奖励实时流向质押者。无锁仓，随时可赎回。"
            )}
          </p>

          {isDev && showTopUp && (
            <div className="pt-4 border-t border-[#ECEEF2] space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setRewardMode("instant")}
                    className={`pb-0.5 font-semibold ${
                      rewardMode === "instant"
                        ? "text-[#0B0D12] border-b border-[#0B0D12]"
                        : "text-[#6B7280]"
                    }`}
                  >
                    Instant
                  </button>
                  <button
                    type="button"
                    onClick={() => setRewardMode("stream")}
                    className={`pb-0.5 font-semibold ${
                      rewardMode === "stream"
                        ? "text-[#0B0D12] border-b border-[#0B0D12]"
                        : "text-[#6B7280]"
                    }`}
                  >
                    Stream (Withdrawable)
                  </button>
                </div>
                <div className="flex items-center gap-1.5">
                  {(["ETH", "WETH", "MRDN"] as const).map((src) => (
                    <button
                      key={src}
                      type="button"
                      onClick={() => setRewardSource(src)}
                      className={`px-2 py-0.5 border text-[11px] font-mono ${
                        rewardSource === src
                          ? "border-[#0B0D12] bg-[#0B0D12] text-white"
                          : "border-[#D9DCE3] text-[#525866]"
                      }`}
                    >
                      {src === "MRDN" ? "$MRDN" : src}
                    </button>
                  ))}
                  {rewardMode === "stream" &&
                    [7, 14, 30].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setStreamDays(d)}
                        className={`px-2 py-0.5 border text-[11px] font-mono ${
                          streamDays === d
                            ? "border-[#0B0D12] bg-[#F3F4F6] text-[#0B0D12] font-semibold"
                            : "border-[#E2E4EA] text-[#6B7280]"
                        }`}
                      >
                        {d}d
                      </button>
                    ))}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={rewardAmt}
                  onChange={(e) => setRewardAmt(e.target.value)}
                  placeholder={rewardSource === "MRDN" ? "100000 $MRDN" : `0.01 ${rewardSource}`}
                  className="flex-1 px-3 py-2 border border-[#D9DCE3] focus:border-[#0B0D12] focus:outline-none text-sm font-mono bg-[#FAFAF8]"
                />
                <button
                  type="button"
                  disabled={distBusy || (rewardMode === "instant" && totalStaked <= 0)}
                  onClick={handleDistribute}
                  className="px-4 py-2 bg-[#0B0D12] hover:bg-[#1F2430] disabled:opacity-45 text-white text-xs font-semibold transition inline-flex items-center gap-1.5 shrink-0"
                >
                  {distBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {rewardMode === "instant" ? "Distribute" : `Stream ${streamDays}d`}
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[#6B7280]">
                <span>
                  Bal:{" "}
                  {rewardSource === "ETH"
                    ? `${userEthBal.toFixed(4)} ETH`
                    : rewardSource === "WETH"
                      ? `${userWethBal.toFixed(4)} WETH`
                      : `${fmtWhole(userWalletBal)} $MRDN`}
                </span>
                <span>
                  Un-distributed: {undistributedWeth.toFixed(4)} WETH ·{" "}
                  {fmtCompact(undistributedMrdn)} $MRDN
                </span>
              </div>

              {distErr && <div className="text-xs text-red-600">{distErr}</div>}
              {distMsg && <div className="text-xs text-emerald-700">{distMsg}</div>}

              {isOwner && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={withdrawBusy !== null || undistributedWeth <= 0}
                    onClick={() => handleWithdrawUndistributed("WETH")}
                    className="py-2 border border-[#D9DCE3] hover:border-[#0B0D12] disabled:opacity-40 text-xs font-semibold text-[#0B0D12] transition inline-flex items-center justify-center gap-1.5"
                  >
                    {withdrawBusy === "WETH" && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    Withdraw WETH ({undistributedWeth.toFixed(4)})
                  </button>
                  <button
                    type="button"
                    disabled={withdrawBusy !== null || undistributedMrdn <= 0}
                    onClick={() => handleWithdrawUndistributed("MRDN")}
                    className="py-2 border border-[#D9DCE3] hover:border-[#0B0D12] disabled:opacity-40 text-xs font-semibold text-[#0B0D12] transition inline-flex items-center justify-center gap-1.5"
                  >
                    {withdrawBusy === "MRDN" && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    Withdraw $MRDN ({fmtCompact(undistributedMrdn)})
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Active Stakers Leaderboard (Yutori hairline table) */}
      <section className="border border-[#E2E4EA] bg-white">
        <div className="px-6 py-4 border-b border-[#E2E4EA] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <h2 className="text-xs font-medium text-[#6B7280]">{t("Active stakers", "活跃质押者")}</h2>
            <span className="text-xs font-mono text-[#0B0D12] font-semibold">
              {activeStakers.length || stakerCount}
            </span>
          </div>
          {totalStakedUsd > 0 && (dailyStreamWeth > 0 || dailyStreamMrdn > 0) && (
            <span className="text-xs font-mono text-[#059669]">
              Est.{" "}
              {Math.round(
                (((dailyStreamWeth * ethPriceUsd + dailyStreamMrdn * mrdnPriceUsd) * 365) /
                  totalStakedUsd) *
                  100
              ).toLocaleString("en-US")}
              % APR
            </span>
          )}
        </div>

        {loadingStakers ? (
          <div className="px-6 py-8 text-xs font-mono text-[#6B7280]">{t("Loading active stakers…", "正在加载活跃质押者…")}</div>
        ) : activeStakers.length === 0 ? (
          <div className="px-6 py-8 text-xs text-[#6B7280]">{t("No active stakers yet.", "暂无活跃质押者。")}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#ECEEF2] text-[11px] font-medium text-[#6B7280]">
                  <th className="py-3 pl-6 pr-3 w-10">#</th>
                  <th className="py-3 px-3">{t("Wallet", "钱包地址")}</th>
                  <th className="py-3 px-3 text-right">{t("Staked $MRDN", "已质押 $MRDN")}</th>
                  <th className="py-3 px-3 text-right">{t("Share", "占比")}</th>
                  <th className="py-3 px-3 text-right">{t("S1 Points (3×)", "第一季积分 (3×)")}</th>
                  <th className="py-3 pl-3 pr-6 text-right">{t("Pending rewards", "待领奖励")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECEEF2] text-xs font-mono">
                {activeStakers.map((row, idx) => {
                  const share = totalStaked > 0 ? (row.staked / totalStaked) * 100 : 0;
                  const isMe =
                    Boolean(address) && row.address.toLowerCase() === address!.toLowerCase();
                  return (
                    <tr key={row.address} className="hover:bg-[#FAFAF8] transition">
                      <td className="py-3.5 pl-6 pr-3 text-[#6B7280]">{idx + 1}</td>
                      <td className="py-3.5 px-3">
                        <div className="inline-flex items-center gap-2">
                          <a
                            href={`https://explorer.inkonchain.com/address/${row.address}`}
                            target="_blank"
                            rel="noreferrer"
                            className="text-[#0B0D12] hover:underline underline-offset-2 inline-flex items-center gap-1"
                          >
                            <InkAddress address={row.address} showAvatar avatarSize={18} />
                            <ExternalLink className="w-3 h-3 text-[#9CA3AF]" />
                          </a>
                          {isMe && (
                            <span className="px-1.5 py-0.5 border border-[#0B0D12] text-[10px] font-semibold text-[#0B0D12]">
                              YOU
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-right">
                        <div className="font-semibold text-[#0B0D12]">{fmtWhole(row.staked)}</div>
                        <div className="text-[11px] text-[#6B7280]">
                          {formatUsd(row.staked * mrdnPriceUsd)}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-right">
                        <div className="text-[#0B0D12]">{share.toFixed(2)}%</div>
                        <div className="mt-1 ml-auto w-16 h-1 bg-[#ECEEF2] overflow-hidden">
                          <div
                            className="h-full bg-[#0B0D12]"
                            style={{ width: `${Math.min(100, Math.max(2, share))}%` }}
                          />
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-right whitespace-nowrap">
                        <div className="font-semibold text-[#059669] tabular-nums">
                          {Math.round((row.staked / 1000) * 3).toLocaleString()} pts
                        </div>
                        <div className="text-[10px] text-[#6B7280]">3× boost</div>
                      </td>
                      <td className="py-3.5 pl-3 pr-6 text-right">
                        <div className="text-[#059669]">{row.pendingWeth.toFixed(5)} WETH</div>
                        <div className="text-[11px] text-[#525866]">
                          {fmtCompact(row.pendingMrdn)} $MRDN
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
