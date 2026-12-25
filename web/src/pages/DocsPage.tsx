import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  ExternalLink,
  ChevronDown,
  BookOpen,
} from "lucide-react";
import { useDeployment } from "../hooks/useLaunchpadData";
import { getExplorerUrl } from "../config/chains";
import { useWallet } from "../context/WalletContext";

interface TocItem {
  id: string;
  label: string;
}

interface DocPageDef {
  slug: string;
  group: "Start" | "Using MERIDIAN" | "Under the hood";
  title: string;
  subtitle: string;
  toc: TocItem[];
  render: (ctx: {
    factoryAddr: string;
    vaultFactoryAddr: string;
    chainId: number;
    copied: string | null;
    copy: (key: string, val: string) => void;
  }) => React.ReactNode;
}

const DOC_GROUPS: Array<"Start" | "Using MERIDIAN" | "Under the hood"> = [
  "Start",
  "Using MERIDIAN",
  "Under the hood",
];

function SectionHeading({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <h2
      id={id}
      className="scroll-mt-24 font-serif text-2xl sm:text-[28px] text-[#0B0D12] leading-snug pt-8 pb-2 border-t border-[#ECEEF2] first:border-t-0 first:pt-0"
    >
      {children}
    </h2>
  );
}

function Callout({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl bg-white border border-[#E2E4EA] p-4 sm:p-5 space-y-1.5">
      <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">{title}</div>
      <div className="text-sm leading-relaxed text-[#374151]">{children}</div>
    </div>
  );
}

function ContractRow({
  label,
  addr,
  note,
  chainId,
  copied,
  copy,
}: {
  label: string;
  addr: string;
  note: string;
  chainId: number;
  copied: string | null;
  copy: (key: string, val: string) => void;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 py-3.5 border-b border-[#ECEEF2] last:border-b-0">
      <div>
        <div className="text-sm font-semibold text-[#0B0D12]">{label}</div>
        <div className="text-xs text-[#6B7280]">{note}</div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <code className="text-xs font-mono bg-[#F3F4F6] text-[#0B0D12] px-2.5 py-1 rounded-lg">
          {addr.slice(0, 8)}…{addr.slice(-6)}
        </code>
        <button
          type="button"
          onClick={() => copy(label, addr)}
          className="p-1.5 rounded-lg bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#525866] transition"
          title="Copy full address"
        >
          {copied === label ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
        </button>
        <a
          href={getExplorerUrl(chainId, "address", addr)}
          target="_blank"
          rel="noreferrer"
          className="p-1.5 rounded-lg bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#525866] transition"
          title="View on Ink Explorer"
        >
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>
    </div>
  );
}

function CodeBlock({
  id,
  label,
  code,
  copied,
  copy,
}: {
  id: string;
  label: string;
  code: string;
  copied: string | null;
  copy: (key: string, val: string) => void;
}) {
  return (
    <div className="rounded-2xl border border-[#E2E4EA] bg-[#0B0D12] text-[#E5E7EB] overflow-hidden">
      <div className="flex items-center justify-between px-4 py-2 border-b border-white/10 bg-white/[0.03]">
        <span className="text-[11px] font-mono uppercase tracking-wider text-[#9CA3AF]">{label}</span>
        <button
          type="button"
          onClick={() => copy(id, code)}
          className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#D1D5DB] hover:text-white transition"
        >
          {copied === id ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied === id ? "Copied" : "Copy"}</span>
        </button>
      </div>
      <pre className="p-4 text-xs font-mono leading-relaxed overflow-x-auto">{code}</pre>
    </div>
  );
}

const DOC_PAGES: DocPageDef[] = [
  {
    slug: "overview",
    group: "Start",
    title: "What MERIDIAN is",
    subtitle:
      "MERIDIAN is a permissionless token launchpad and leveraged equity vault protocol settled 100% on-chain on Ink Mainnet (chain ID 57073).",
    toc: [
      { id: "three-parts", label: "Three parts" },
      { id: "why-xstocks", label: "Why xStocks & Crypto pairs" },
      { id: "noncustodial", label: "Who holds what" },
      { id: "where-next", label: "Where to go next" },
    ],
    render: () => (
      <div className="space-y-5 text-sm sm:text-[15px] leading-relaxed text-[#374151]">
        <SectionHeading id="three-parts">Three parts</SectionHeading>
        <p>
          Every token launched on MERIDIAN combines three immutable on-chain contracts deployed in a single transaction on
          Ink Mainnet:
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {[
            {
              title: "1. DeepToken",
              desc: "Fixed-supply ERC-20 minted once at launch. No owner, no mint function, no pause, and no hidden transfer tax.",
            },
            {
              title: "2. Uniswap V4 Bonding Curve",
              desc: "Single-sided Uniswap V4 pool anchored to an official Ink xStock or crypto pair — $0 LP needed, permanently locked NFT, and auto-indexed by DexScreener.",
            },
            {
              title: "3. MeridianX Vaults",
              desc: "On-chain 2x–5x leveraged xStock vaults backed by real Ink xStocks with live NAV pricing and instant mint/redeem.",
            },
          ].map((c) => (
            <div key={c.title} className="rounded-2xl bg-white border border-[#E2E4EA] p-4 space-y-1.5">
              <div className="font-semibold text-[#0B0D12] text-sm">{c.title}</div>
              <p className="text-xs leading-relaxed text-[#525866]">{c.desc}</p>
            </div>
          ))}
        </div>

        <SectionHeading id="why-xstocks">Why xStocks &amp; Crypto pairs</SectionHeading>
        <p>
          Instead of isolating new coins in a single volatile base asset, MERIDIAN lets creators anchor liquidity to{" "}
          <strong className="text-[#0B0D12]">30 DEX-liquid Ink Mainnet assets</strong> — 13 wrapped equity xStocks
          (including NVDAx, AAPLx, TSLAx, MSFTx, COINx, GOOGLx, AMZNx, wSPYx, wQQQx) and 16 liquid crypto assets
          (including native <strong className="text-[#0B0D12]">ETH</strong>, Circle{" "}
          <strong className="text-[#0B0D12]">USDC</strong>, USDT0, kBTC, weETH, and LINK).
        </p>
        <p>
          When traders swap a coin paired with NVDAx, the pool accumulates fees directly in NVDAx. When paired with ETH,
          users can spend native Ink ETH directly — MERIDIAN automatically wraps ETH to canonical WETH on the fly.
        </p>

        <SectionHeading id="noncustodial">Who holds what</SectionHeading>
        <p>
          MERIDIAN is strictly noncustodial. Your wallet signs every transaction directly against Ink Mainnet contracts.
          Initial token supply is transferred atomically to the pool at deployment and locked permanently — no admin key
          can withdraw pool liquidity or alter a launched token&apos;s supply.
        </p>

        <SectionHeading id="where-next">Where to go next</SectionHeading>
        <ul className="space-y-2.5 text-sm">
          {[
            ["getting-started", "Getting started", "Connect your wallet to Ink Mainnet and make your first launch or trade."],
            ["launching", "Launching a token", "Walk through the 5-step studio: identity, pair, supply, fees, anti-snipe, and first buy."],
            ["fees-and-burn", "Fees & Burn", "How 1%–10% trade fees split between holders/burn, creators, multi-wallet splits, and protocol."],
            ["vaults", "MeridianX Vaults", "How 2x–5x leveraged xStock vaults work on-chain."],
            ["contracts", "Smart Contracts", "All live Ink Mainnet contract addresses."],
          ].map(([slug, label, desc]) => (
            <li key={slug} className="flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-2">
              <Link to={`/docs/${slug}`} className="font-semibold text-emerald-700 hover:underline shrink-0">
                {label}
              </Link>
              <span className="text-[#6B7280] text-xs sm:text-sm">{desc}</span>
            </li>
          ))}
        </ul>
      </div>
    ),
  },
  {
    slug: "getting-started",
    group: "Start",
    title: "Getting started",
    subtitle: "Four steps from a browser wallet to launching or trading your first token on Ink Mainnet.",
    toc: [
      { id: "network", label: "Ink Mainnet network" },
      { id: "wallet", label: "Connect & switch chain" },
      { id: "gas", label: "Gas & base assets" },
      { id: "profile", label: "Track everything in Profile" },
    ],
    render: () => (
      <div className="space-y-5 text-sm sm:text-[15px] leading-relaxed text-[#374151]">
        <SectionHeading id="network">Ink Mainnet network</SectionHeading>
        <p>MERIDIAN settles exclusively on Ink Mainnet. Connecting your wallet adds or switches to Ink automatically:</p>
        <div className="rounded-2xl bg-white border border-[#E2E4EA] overflow-hidden text-xs sm:text-sm">
          <div className="grid grid-cols-2 border-b border-[#ECEEF2] px-4 py-2.5 bg-[#F8F9FA] font-semibold text-[#0B0D12]">
            <span>Parameter</span>
            <span>Value</span>
          </div>
          {[
            ["Network Name", "Ink Mainnet"],
            ["Chain ID", "57073"],
            ["Currency", "ETH"],
            ["RPC Endpoint", "https://rpc-gel.inkonchain.com"],
            ["Block Explorer", "https://explorer.inkonchain.com"],
          ].map(([k, v]) => (
            <div key={k} className="grid grid-cols-2 border-b border-[#ECEEF2] last:border-b-0 px-4 py-2.5">
              <span className="text-[#6B7280]">{k}</span>
              <span className="font-mono text-[#0B0D12] break-all">{v}</span>
            </div>
          ))}
        </div>

        <SectionHeading id="wallet">Connect &amp; switch chain</SectionHeading>
        <p>
          Click <strong className="text-[#0B0D12]">Connect</strong> in the top-right header. MERIDIAN supports EIP-6963
          multi-wallet discovery (MetaMask, Rabby, Coinbase Wallet, Phantom EVM, OKX Wallet, and any injected EVM
          wallet). If you are on another network, MERIDIAN prompts a one-click switch to Ink (57073).
        </p>

        <SectionHeading id="gas">Gas &amp; base assets</SectionHeading>
        <p>
          Ink is an OP Stack L2 with sub-cent transaction fees. Keep a small amount of native{" "}
          <strong className="text-[#0B0D12]">ETH</strong> on Ink for gas. For trading or initial buys on the{" "}
          <strong className="text-[#0B0D12]">ETH pair</strong>, you do not need to wrap ETH manually — MERIDIAN detects
          your combined native ETH + WETH balance and auto-wraps only the shortfall inside the buy flow.
        </p>

        <SectionHeading id="profile">Track everything in Profile</SectionHeading>
        <p>
          Open <Link to="/profile" className="text-emerald-700 font-semibold hover:underline">/profile</Link> (or click
          your connected wallet pill) to view every token you created, claim/cycle accrued fees in one click, inspect
          your live token &amp; vault holdings, and unwrap WETH back to native ETH.
        </p>
      </div>
    ),
  },
  {
    slug: "launching",
    group: "Using MERIDIAN",
    title: "Launching a token",
    subtitle: "The 5-step Launch Studio deploys a fixed-supply token and seeds its AMM pool in one atomic transaction.",
    toc: [
      { id: "step-identity", label: "1. Identity & image" },
      { id: "step-market", label: "2. Anchor pair & supply" },
      { id: "step-fees", label: "3. Trade fees & routing" },
      { id: "step-antisnipe", label: "4. Anti-snipe" },
      { id: "step-firstbuy", label: "5. Atomic first buy" },
    ],
    render: () => (
      <div className="space-y-5 text-sm sm:text-[15px] leading-relaxed text-[#374151]">
        <SectionHeading id="step-identity">1. Identity &amp; image</SectionHeading>
        <p>
          Set your token <strong className="text-[#0B0D12]">Name</strong> (up to 48 chars),{" "}
          <strong className="text-[#0B0D12]">Symbol</strong> (up to 16 chars), optional description, and up to four
          social links (Website, X, Telegram, Discord). You can upload, drag-and-drop, or paste an image — MERIDIAN
          automatically compresses uploads to a compact on-chain data URI (≤ 1.6 KB) so deployment gas remains low on
          every browser including iOS Safari.
        </p>

        <SectionHeading id="step-market">2. Anchor pair &amp; supply</SectionHeading>
        <p>
          Pick any of the <strong className="text-[#0B0D12]">30 verified Ink pairs</strong> across{" "}
          <strong className="text-[#0B0D12]">xStocks</strong> (30) and <strong className="text-[#0B0D12]">Crypto</strong>{" "}
          (16). Choose a supply preset (<code className="font-mono text-xs bg-[#F3F4F6] px-1.5 py-0.5 rounded">1B</code>,{" "}
          <code className="font-mono text-xs bg-[#F3F4F6] px-1.5 py-0.5 rounded">10B</code>,{" "}
          <code className="font-mono text-xs bg-[#F3F4F6] px-1.5 py-0.5 rounded">100B</code>,{" "}
          <code className="font-mono text-xs bg-[#F3F4F6] px-1.5 py-0.5 rounded">1T</code>) or type any custom supply up
          to <code className="font-mono text-xs bg-[#F3F4F6] px-1.5 py-0.5 rounded">1Q</code>. The entire supply is
          minted once and locked into the pool.
        </p>

        <SectionHeading id="step-fees">3. Trade fees &amp; routing</SectionHeading>
        <p>
          Select a per-trade fee (<strong className="text-[#0B0D12]">1%, 2%, 3%, 5%, or 10%</strong>) and decide where
          the creator/recipient share goes: <strong className="text-[#0B0D12]">Holders &amp; Burn</strong>,{" "}
          <strong className="text-[#0B0D12]">Your wallet</strong>,{" "}
          <strong className="text-[#0B0D12]">Split across 2–4 wallets</strong> (exact percentages summing to 100%), or{" "}
          <strong className="text-[#0B0D12]">Another wallet</strong>. All parameters are immutable once deployed.
        </p>

        <SectionHeading id="step-antisnipe">4. Anti-snipe</SectionHeading>
        <p>
          Toggle <strong className="text-[#0B0D12]">Anti-snipe</strong> on to deter launch-block bots. Buy fees start
          at <strong className="text-[#0B0D12]">25%</strong> at block 0 and decay linearly down to your chosen trade fee
          over 60 seconds. Your atomic first buy bypasses the anti-snipe surcharge.
        </p>

        <SectionHeading id="step-firstbuy">5. Atomic first buy</SectionHeading>
        <p>
          Optionally specify a first-buy amount in the chosen pair asset (e.g., ETH, USDC, or NVDAx). The purchase
          executes atomically inside <code className="font-mono text-xs bg-[#F3F4F6] px-1.5 py-0.5 rounded">launchWith()</code>{" "}
          with slippage protection so nobody can front-run your opening entry.
        </p>
      </div>
    ),
  },
  {
    slug: "trading",
    group: "Using MERIDIAN",
    title: "Trading & Uniswap V4",
    subtitle: "Single-sided Uniswap V4 bonding curves starting at $4,000 MCAP, DexScreener auto-indexing, and native ETH support.",
    toc: [
      { id: "amm-curve", label: "Single-sided V4 curve" },
      { id: "native-eth", label: "Native ETH auto-wrap" },
      { id: "slippage", label: "QuoterV2 & SwapRouter02" },
      { id: "charts", label: "Live chart, history & holders" },
    ],
    render: () => (
      <div className="space-y-5 text-sm sm:text-[15px] leading-relaxed text-[#374151]">
        <SectionHeading id="amm-curve">Single-sided V4 curve</SectionHeading>
        <p>
          Every launch deploys directly onto official{" "}
          <strong className="text-[#0B0D12]">Uniswap V4 on Ink Mainnet</strong> (1% LP fee tier,{" "}
          <code className="font-mono text-xs bg-[#F3F4F6] px-1.5 py-0.5 rounded">tickSpacing = 200</code>) with 100% of
          supply placed in a permanently locked single-sided concentrated liquidity range starting at{" "}
          <strong className="text-[#0B0D12]">$4,000 opening market cap</strong>. Because it is a real Uniswap V4 pool,
          every token is automatically indexed by <strong className="text-[#0B0D12]">DexScreener</strong> from the very
          first swap.
        </p>

        <SectionHeading id="native-eth">Native ETH auto-wrap</SectionHeading>
        <p>
          Pools paired with <strong className="text-[#0B0D12]">ETH</strong> settle against canonical Ink WETH (
          <code className="font-mono text-xs bg-[#F3F4F6] px-1.5 py-0.5 rounded">0x4200…0006</code>). When you buy on an
          ETH-paired token, MERIDIAN displays your combined native ETH + WETH balance and automatically deposits only
          the needed native ETH into WETH before executing the swap.
        </p>

        <SectionHeading id="slippage">QuoterV2 &amp; SwapRouter02</SectionHeading>
        <p>
          Live quotes are fetched from official Ink{" "}
          <code className="font-mono text-xs bg-[#F3F4F6] px-1.5 py-0.5 rounded">QuoterV2</code> and executed via{" "}
          <code className="font-mono text-xs bg-[#F3F4F6] px-1.5 py-0.5 rounded">SwapRouter02</code>, with automatic
          decimal handling for 6-decimal stablecoins (USDC, USDT0, PYUSD, EURC), 8-decimal kBTC, and 18-decimal ETH
          &amp; xStocks. You can pick <strong className="text-[#0B0D12]">0.5%, 1%, or 3%</strong> slippage protection on
          every swap.
        </p>

        <SectionHeading id="charts">Live chart, history &amp; holders</SectionHeading>
        <p>
          Token detail pages render a live <strong className="text-[#0B0D12]">TradingView Candlestick Chart</strong>,
          complete <strong className="text-[#0B0D12]">Buy / Sell History</strong>, and{" "}
          <strong className="text-[#0B0D12]">Top Holders</strong> sourced directly from Uniswap V4{" "}
          <code className="font-mono text-xs bg-[#F3F4F6] px-1.5 py-0.5 rounded">Swap</code> events and Ink Explorer.
        </p>
      </div>
    ),
  },
  {
    slug: "fees-and-burn",
    group: "Using MERIDIAN",
    title: "Fees & Burn",
    subtitle: "Transparent on-chain fee splits with permanent supply burns and permissionless fee cycling.",
    toc: [
      { id: "fee-tiers", label: "Trade fee tiers" },
      { id: "fee-routing", label: "Recipient modes" },
      { id: "cycle-fees", label: "Cycling & claiming fees" },
    ],
    render: () => (
      <div className="space-y-5 text-sm sm:text-[15px] leading-relaxed text-[#374151]">
        <SectionHeading id="fee-tiers">LP fee split</SectionHeading>
        <p>
          Every Uniswap V4 pool collects a <strong className="text-[#0B0D12]">1.00% LP trading fee</strong> on the
          permanently locked LP NFT. When fees are collected via{" "}
          <code className="font-mono text-xs bg-[#F3F4F6] px-1.5 py-0.5 rounded">collectFees()</code>,{" "}
          <strong className="text-[#0B0D12]">80%</strong> of anchor fees go to the configured creator/split wallets,{" "}
          <strong className="text-[#0B0D12]">20%</strong> go to the MERIDIAN treasury, and{" "}
          <strong className="text-[#0B0D12]">100%</strong> of collected token fees are permanently burned to{" "}
          <code className="font-mono text-xs bg-[#F3F4F6] px-1.5 py-0.5 rounded">0x…dEaD</code>.
        </p>

        <SectionHeading id="fee-routing">Recipient modes</SectionHeading>
        <div className="rounded-2xl bg-white border border-[#E2E4EA] overflow-hidden text-xs sm:text-sm">
          <div className="grid grid-cols-3 border-b border-[#ECEEF2] px-4 py-2.5 bg-[#F8F9FA] font-semibold text-[#0B0D12]">
            <span>Mode</span>
            <span>Contract value</span>
            <span>Behavior</span>
          </div>
          {[
            ["Holders & Burn", "feeMode = 1", "Half of the token cut is permanently burned on cycle; anchor fees split to recipients & treasury."],
            ["Creator / Single Wallet", "feeMode = 0", "100% of the recipient share accrues to your wallet or a custom 0x address."],
            ["Split (2–4 Wallets)", "feeMode = 2", "Recipient share is divided across 2 to 4 wallets by exact basis points summing to 10,000 bps."],
          ].map(([m, c, b]) => (
            <div key={m} className="grid grid-cols-3 border-b border-[#ECEEF2] last:border-b-0 px-4 py-3 gap-2">
              <span className="font-semibold text-[#0B0D12]">{m}</span>
              <span className="font-mono text-[#525866]">{c}</span>
              <span className="text-[#525866]">{b}</span>
            </div>
          ))}
        </div>

        <SectionHeading id="cycle-fees">Collecting &amp; burning fees</SectionHeading>
        <p>
          Anyone can call <code className="font-mono text-xs bg-[#F3F4F6] px-1.5 py-0.5 rounded">collectFees(token)</code>{" "}
          on <code className="font-mono text-xs bg-[#F3F4F6] px-1.5 py-0.5 rounded">MeridianV3Factory</code> from the
          token page or your <Link to="/profile" className="text-emerald-700 font-semibold hover:underline">Profile</Link>{" "}
          page to harvest accrued Uniswap V4 LP fees, burn token fees to the dead address, and distribute anchor fees.
        </p>
      </div>
    ),
  },
  {
    slug: "anti-snipe",
    group: "Using MERIDIAN",
    title: "Anti-snipe",
    subtitle: "Optional 60-second linear fee decay enforced directly in the pool contract.",
    toc: [
      { id: "how-it-works", label: "How decay works" },
      { id: "exemptions", label: "Who is exempt" },
    ],
    render: () => (
      <div className="space-y-5 text-sm sm:text-[15px] leading-relaxed text-[#374151]">
        <SectionHeading id="how-it-works">How decay works</SectionHeading>
        <p>
          When enabled at launch, <code className="font-mono text-xs bg-[#F3F4F6] px-1.5 py-0.5 rounded">DeepPool</code>{" "}
          computes the active buy fee dynamically using{" "}
          <code className="font-mono text-xs bg-[#F3F4F6] px-1.5 py-0.5 rounded">block.timestamp - launchedAt</code>:
        </p>
        <Callout title="Linear Decay Formula">
          At <code className="font-mono text-xs">t = 0s</code>, buy fee starts at{" "}
          <strong className="text-[#0B0D12]">25% (2,500 bps)</strong>. Every second over the next{" "}
          <strong className="text-[#0B0D12]">60 seconds</strong>, the surcharge decays linearly until{" "}
          <code className="font-mono text-xs">t ≥ 60s</code>, when it permanently settles at the token&apos;s base trade
          fee.
        </Callout>

        <SectionHeading id="exemptions">Who is exempt</SectionHeading>
        <ul className="list-disc pl-5 space-y-1.5">
          <li>
            <strong className="text-[#0B0D12]">Creator atomic first buy</strong>: Executed via{" "}
            <code className="font-mono text-xs bg-[#F3F4F6] px-1.5 py-0.5 rounded">DeepFactory.launchWith()</code>, so
            the creator pays only the base trade fee.
          </li>
          <li>
            <strong className="text-[#0B0D12]">Sells</strong>: Anti-snipe applies strictly to buys during the first 60
            seconds; selling is never penalized by the anti-snipe surcharge.
          </li>
        </ul>
      </div>
    ),
  },
  {
    slug: "vaults",
    group: "Using MERIDIAN",
    title: "MeridianX Vaults",
    subtitle: "On-chain 2x–5x leveraged xStock vaults backed by official Ink tokenized equities.",
    toc: [
      { id: "vault-overview", label: "How MeridianX works" },
      { id: "mint-redeem", label: "Minting & redeeming" },
      { id: "vault-risk", label: "Leverage & risk" },
    ],
    render: () => (
      <div className="space-y-5 text-sm sm:text-[15px] leading-relaxed text-[#374151]">
        <SectionHeading id="vault-overview">How MeridianX works</SectionHeading>
        <p>
          MeridianX vaults wrap official Ink xStocks (such as NVDAx, TSLAx, AAPLx, MSTRx, and COINx) into tokenized
          leveraged ERC-20 shares (<strong className="text-[#0B0D12]">2x to 5x</strong>) managed by{" "}
          <code className="font-mono text-xs bg-[#F3F4F6] px-1.5 py-0.5 rounded">DeepXVaultFactory</code>. Each vault
          tracks a live on-chain <strong className="text-[#0B0D12]">NAV per share</strong> and enforces a transparent TVL
          cap.
        </p>

        <SectionHeading id="mint-redeem">Minting &amp; redeeming</SectionHeading>
        <p>
          Deposit the vault&apos;s underlying xStock on{" "}
          <Link to="/deepx" className="text-emerald-700 font-semibold hover:underline">/deepx</Link> to mint leveraged
          shares at current NAV, or burn shares at any time to redeem back to the underlying xStock. All positions also
          appear automatically under the <strong className="text-[#0B0D12]">Vaults</strong> tab in your{" "}
          <Link to="/profile" className="text-emerald-700 font-semibold hover:underline">Profile</Link>.
        </p>

        <SectionHeading id="vault-risk">Leverage &amp; risk</SectionHeading>
        <Callout title="Volatility Notice">
          Leveraged vaults amplify both upside and downside moves relative to the underlying equity and are subject to
          volatility decay over multi-day choppy markets. Size positions accordingly.
        </Callout>
      </div>
    ),
  },
  {
    slug: "pairs",
    group: "Under the hood",
    title: "Official Pairs (46)",
    subtitle: "Every anchor token registered on DeepFactory is verified on-chain on Ink Mainnet.",
    toc: [
      { id: "xstocks-list", label: "xStocks & ETFs (30)" },
      { id: "crypto-list", label: "Crypto & Stablecoins (16)" },
      { id: "decimals", label: "Multi-decimal precision" },
    ],
    render: () => (
      <div className="space-y-5 text-sm sm:text-[15px] leading-relaxed text-[#374151]">
        <SectionHeading id="xstocks-list">xStocks &amp; ETFs (30)</SectionHeading>
        <p>
          MERIDIAN supports 13 DEX-liquid wrapped tokenized equity and ETF contracts (`w*x`) on Ink Mainnet:
        </p>
        <div className="flex flex-wrap gap-1.5">
          {[
            "NVDAx", "AAPLx", "TSLAx", "MSFTx", "COINx", "GOOGLx", "PLTRx", "SPCXx", "MSTRx", "HIMSx",
            "AMCx", "MNSTx", "CMGx", "SBUXx", "DPZx", "PEPx", "KOx", "DASHx", "AMZNx", "NFLXx",
            "AMDx", "PYPLx", "MRNAx", "CRCLx", "OKLOx", "ANTx", "SNDKx", "wSPYx", "wQQQx", "XLEx",
          ].map((sym) => (
            <span
              key={sym}
              className="font-mono text-xs px-2.5 py-1 rounded-full bg-white border border-[#E2E4EA] text-[#0B0D12]"
            >
              {sym}
            </span>
          ))}
        </div>

        <SectionHeading id="crypto-list">Crypto &amp; Stablecoins (16)</SectionHeading>
        <div className="flex flex-wrap gap-1.5">
          {[
            "ETH (WETH)", "USDC", "USDT0", "kBTC", "weETH", "ezETH", "rsETH", "LINK",
            "XAUt0", "RLUSD", "USDG", "PYUSD", "GHO", "EURC", "SolvBTC", "wFRAX",
          ].map((sym) => (
            <span
              key={sym}
              className="font-mono text-xs px-2.5 py-1 rounded-full bg-white border border-[#E2E4EA] text-[#0B0D12]"
            >
              {sym}
            </span>
          ))}
        </div>

        <SectionHeading id="decimals">Multi-decimal precision</SectionHeading>
        <p>
          Every quote, wallet balance, approval, swap amount, and chart point respects each anchor token&apos;s native
          ERC-20 decimals (<code className="font-mono text-xs bg-[#F3F4F6] px-1.5 py-0.5 rounded">6</code> for
          USDC/USDT0/USDG/PYUSD/EURC/XAUt0, <code className="font-mono text-xs bg-[#F3F4F6] px-1.5 py-0.5 rounded">8</code>{" "}
          for kBTC, and <code className="font-mono text-xs bg-[#F3F4F6] px-1.5 py-0.5 rounded">18</code> for ETH and
          all xStocks).
        </p>
      </div>
    ),
  },
  {
    slug: "contracts",
    group: "Under the hood",
    title: "Smart Contracts",
    subtitle: "Live canonical addresses on Ink Mainnet (chain ID 57073).",
    toc: [
      { id: "core-contracts", label: "Core protocol" },
      { id: "anchor-contracts", label: "Key anchor tokens" },
    ],
    render: ({ factoryAddr, vaultFactoryAddr, chainId, copied, copy }) => (
      <div className="space-y-5 text-sm sm:text-[15px] leading-relaxed text-[#374151]">
        <SectionHeading id="core-contracts">Core protocol</SectionHeading>
        <div className="rounded-2xl bg-white border border-[#E2E4EA] px-4 sm:px-5">
          <ContractRow
            label="MeridianV3Factory (MERIDIAN)"
            addr={factoryAddr}
            note="Uniswap V4 single-sided bonding-curve launcher (30 DEX-liquid anchors · DexScreener-native)"
            chainId={chainId}
            copied={copied}
            copy={copy}
          />
          <ContractRow
            label="Uniswap V4 Factory (Ink)"
            addr="0x640887A9ba3A9C53Ed27D0F7e8246A4F933f3424"
            note="Official Uniswap V4 Pool Factory on Ink Mainnet"
            chainId={chainId}
            copied={copied}
            copy={copy}
          />
          <ContractRow
            label="Uniswap V4 SwapRouter02 (Ink)"
            addr="0x177778F19E89dD1012BdBe603F144088A95C4B53"
            note="Official Uniswap V4 Swap Router on Ink Mainnet"
            chainId={chainId}
            copied={copied}
            copy={copy}
          />
          <ContractRow
            label="DeepXVaultFactory (MeridianX)"
            addr={vaultFactoryAddr}
            note="2x–5x leveraged xStock vault registry"
            chainId={chainId}
            copied={copied}
            copy={copy}
          />
        </div>

        <SectionHeading id="anchor-contracts">Key anchor tokens</SectionHeading>
        <div className="rounded-2xl bg-white border border-[#E2E4EA] px-4 sm:px-5">
          {[
            ["WETH (Native ETH pair)", "0x4200000000000000000000000000000000000006", "Canonical OP Stack WETH · 18 decimals"],
            ["USDC", "0x2D270e6886d130D724215A266106e6832161EAEd", "Official Circle USDC on Ink · 6 decimals"],
            ["NVDAx", "0xc845b2894dBddd03858fd2D643B4eF725fE0849d", "NVIDIA xStock · 18 decimals"],
            ["AAPLx", "0x9d275685dC284C8eB1C79f6ABA7a63Dc75ec890a", "Apple xStock · 18 decimals"],
            ["TSLAx", "0x8aD3c73F833d3F9A523aB01476625F269aEB7Cf0", "Tesla xStock · 18 decimals"],
            ["MSFTx", "0x5621737f42dAE558b81269FcB9E9E70c19Aa6b35", "Microsoft xStock · 18 decimals"],
            ["COINx", "0x364f210f430eC2448Fc68A49203040F6124096F0", "Coinbase xStock · 18 decimals"],
          ].map(([label, addr, note]) => (
            <ContractRow
              key={label}
              label={label}
              addr={addr}
              note={note}
              chainId={chainId}
              copied={copied}
              copy={copy}
            />
          ))}
        </div>
      </div>
    ),
  },
  {
    slug: "integrations",
    group: "Under the hood",
    title: "Integrations",
    subtitle:
      "Everything platforms, indexers, trading terminals (e.g. fomo), and aggregators need to index and route MERIDIAN launches on Ink Mainnet.",
    toc: [
      { id: "int-quickstart", label: "Network & quickstart" },
      { id: "int-contracts", label: "Core contracts" },
      { id: "int-launches", label: "Indexing launches" },
      { id: "int-poolkey", label: "V4 PoolKey & live price" },
      { id: "int-swaps", label: "Swaps & execution" },
      { id: "int-metadata", label: "Metadata & deep links" },
    ],
    render: ({ factoryAddr, chainId, copied, copy }) => (
      <div className="space-y-5 text-sm sm:text-[15px] leading-relaxed text-[#374151]">
        <Callout title="Built for indexers, aggregators & trading terminals">
          Every MERIDIAN launch on <strong className="text-[#0B0D12]">Ink Mainnet (Chain ID 57073)</strong> deploys
          directly into official <strong className="text-[#0B0D12]">Uniswap V4</strong> pools with standard ERC-20
          tokens, deterministic <code className="font-mono text-xs">PoolKey</code> parameters, and permissionless
          on-chain events. No API key or allowlist is required.
        </Callout>

        <SectionHeading id="int-quickstart">Network &amp; quickstart</SectionHeading>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {[
            ["Chain", "Ink Mainnet (EVM · OP Stack)"],
            ["Chain ID", "57073"],
            ["Public RPC", "https://rpc-gel.inkonchain.com"],
            ["Block Explorer", "https://explorer.inkonchain.com"],
            ["Token Page URL", "https://meridianx.fun/tokens/{tokenAddress}"],
            ["Open-Source ABIs", "https://github.com/meridianxfun/meridian"],
          ].map(([k, v]) => (
            <div key={k} className="rounded-xl bg-white border border-[#E2E4EA] px-3.5 py-2.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#8A909E]">{k}</div>
              <div className="text-xs font-mono text-[#0B0D12] mt-0.5 break-all">{v}</div>
            </div>
          ))}
        </div>

        <SectionHeading id="int-contracts">Core contracts (Ink Mainnet · 57073)</SectionHeading>
        <p>
          All new launches go through <code className="font-mono text-xs bg-[#F3F4F6] px-1.5 py-0.5 rounded">MeridianV4Factory</code>{" "}
          wired directly into Ink&apos;s official Uniswap V4 <code className="font-mono text-xs bg-[#F3F4F6] px-1.5 py-0.5 rounded">PoolManager</code>.
          Legacy V3 launches can also be indexed via <code className="font-mono text-xs bg-[#F3F4F6] px-1.5 py-0.5 rounded">MeridianV3Factory</code>.
        </p>
        <div className="rounded-2xl bg-white border border-[#E2E4EA] px-4">
          {[
            ["MeridianV4Factory", "0x7Ad3869AfcDE3b400aB36Ff198f7479063e62830", "Primary Uniswap V4 token launcher, launches() registry & swapExactIn() router"],
            ["MeridianV4Hook", "0xf993aF2dB3F7e8214615248BDF731c765e1440c0", "Dynamic anti-snipe fee & creator fee hook (permission bits 0x00C0)"],
            ["Uniswap V4 PoolManager", "0x360e68faccca8ca495c1b759fd9eee466db9fb32", "Official Ink V4 PoolManager singleton (Swap events + extsload price)"],
            ["Uniswap V4 UniversalRouter", "0x112908dac86e20e7241b0927479ea3bf935d1fa0", "Official Ink V4 UniversalRouter for standard V4 routing"],
            ["Uniswap V4 Quoter", "0x8928074CA1b241D8Ec02815881c1Af11E8bC5219", "Off-chain quote simulation including dynamic hook fees"],
            ["MeridianV3Factory (Legacy)", factoryAddr, "V3 launchpad factory for earlier Ink launches"],
            ["WETH (Ink)", "0x4200000000000000000000000000000000000006", "Wrapped ETH (V4 native ETH pools use address(0))"],
            ["USDC (Ink)", "0x2D270e6886d130D724215A266106e6832161EAEd", "Native USDC on Ink (6 decimals)"],
            ["MRDN Token", "0xe7d95AF2A587407fCEfc732c8755c3A693bf37E6", "MERIDIAN protocol token"],
          ].map(([label, addr, note]) => (
            <ContractRow
              key={label}
              label={label}
              addr={addr}
              note={note}
              chainId={chainId}
              copied={copied}
              copy={copy}
            />
          ))}
        </div>

        <SectionHeading id="int-launches">Indexing launches (Events &amp; Registry)</SectionHeading>
        <p>
          Subscribe to <code className="font-mono text-xs bg-[#F3F4F6] px-1.5 py-0.5 rounded">TokenLaunchedV4</code>{" "}
          on <code className="font-mono text-xs bg-[#F3F4F6] px-1.5 py-0.5 rounded">MeridianV4Factory</code> for
          real-time token discovery, or backfill the entire launch list with{" "}
          <code className="font-mono text-xs bg-[#F3F4F6] px-1.5 py-0.5 rounded">totalLaunches()</code> and{" "}
          <code className="font-mono text-xs bg-[#F3F4F6] px-1.5 py-0.5 rounded">launches(uint256 index)</code>.
          Note: <code className="font-mono text-xs bg-[#F3F4F6] px-1.5 py-0.5 rounded">quoteToken == address(0)</code>{" "}
          means the pool is paired directly against <strong className="text-[#0B0D12]">Native ETH</strong>.
        </p>
        <CodeBlock
          id="int-code-events"
          label="Solidity ABI · MeridianV4Factory Events & View"
          copied={copied}
          copy={copy}
          code={`event TokenLaunchedV4(
  address indexed token,
  address indexed quoteToken, // address(0) = Native ETH
  bytes32 indexed poolId,
  address creator,
  string name,
  string symbol,
  uint256 totalSupply,
  uint24 baseFee,             // hundredths of a bip (10000 = 1%)
  bool antiSnipe,
  bytes32 socialHash,
  string socials              // JSON metadata string
);

event SwappedV4(
  bytes32 indexed poolId,
  address indexed trader,
  bool zeroForOne,
  int128 amount0Delta,
  int128 amount1Delta
);

function totalLaunches() external view returns (uint256);
function launches(uint256 index) external view returns (
  address token,
  address quoteToken,
  bytes32 poolId,
  address creator,
  uint24 baseFee,
  bool antiSnipe,
  bytes32 socialHash,
  string socials,
  int24 tickLower,
  int24 tickUpper,
  uint128 liquidity,
  uint64 launchedAt
);`}
        />

        <SectionHeading id="int-poolkey">Reconstructing V4 PoolKey &amp; live price</SectionHeading>
        <p>
          Every V4 token launched on MERIDIAN uses the exact same deterministic{" "}
          <code className="font-mono text-xs bg-[#F3F4F6] px-1.5 py-0.5 rounded">PoolKey</code> fields:
          sorted currencies (<code className="font-mono text-xs">currency0 &lt; currency1</code>, where Native ETH{" "}
          <code className="font-mono text-xs">0x000…000</code> is always <code className="font-mono text-xs">currency0</code>),{" "}
          <code className="font-mono text-xs">fee = 0x800000</code> (<code className="font-mono text-xs">DYNAMIC_FEE_FLAG</code>),{" "}
          <code className="font-mono text-xs">tickSpacing = 60</code>, and{" "}
          <code className="font-mono text-xs">hooks = 0xf993aF2dB3F7e8214615248BDF731c765e1440c0</code>.
        </p>
        <CodeBlock
          id="int-code-viem"
          label="TypeScript (viem) · Index Launches & Read Live V4 Spot Price"
          copied={copied}
          copy={copy}
          code={`import { createPublicClient, encodeAbiParameters, http, keccak256, parseAbi } from "viem";

const INK_RPC = "https://rpc-gel.inkonchain.com";
const V4_FACTORY = "0x7Ad3869AfcDE3b400aB36Ff198f7479063e62830";
const V4_HOOK    = "0xf993aF2dB3F7e8214615248BDF731c765e1440c0";
const POOL_MGR   = "0x360e68faccca8ca495c1b759fd9eee466db9fb32";

const client = createPublicClient({ transport: http(INK_RPC) });

// 1. Build Uniswap V4 PoolKey for any MERIDIAN V4 launch
export function buildPoolKey(token: \`0x\${string}\`, quoteToken: \`0x\${string}\`) {
  const [currency0, currency1] =
    token.toLowerCase() < quoteToken.toLowerCase()
      ? [token, quoteToken]
      : [quoteToken, token];
  return { currency0, currency1, fee: 0x800000, tickSpacing: 60, hooks: V4_HOOK } as const;
}

// 2. Read live sqrtPriceX96 directly from PoolManager.extsload (POOLS_SLOT = 6)
export async function readV4SqrtPriceX96(poolId: \`0x\${string}\`): Promise<bigint> {
  const slot = keccak256(
    encodeAbiParameters(
      [{ type: "bytes32" }, { type: "uint256" }],
      [poolId, 6n],
    ),
  );
  const raw = await client.readContract({
    address: POOL_MGR,
    abi: parseAbi(["function extsload(bytes32 slot) view returns (bytes32)"]),
    functionName: "extsload",
    args: [slot],
  });
  return BigInt(raw) & ((1n << 160n) - 1n); // lower 160 bits = sqrtPriceX96
}`}
        />

        <SectionHeading id="int-swaps">Indexing swaps &amp; routing execution</SectionHeading>
        <ul className="list-disc pl-5 space-y-2">
          <li>
            <strong className="text-[#0B0D12]">Swap indexing</strong>: Subscribe to{" "}
            <code className="font-mono text-xs bg-[#F3F4F6] px-1.5 py-0.5 rounded">PoolManager.Swap(bytes32 indexed id, …)</code>{" "}
            filtered by <code className="font-mono text-xs">poolId</code> to capture 100% of trades across every router
            (MERIDIAN UI, UniversalRouter, and third-party aggregators).
          </li>
          <li>
            <strong className="text-[#0B0D12]">Direct execution</strong>: Route swaps either through Uniswap V4{" "}
            <code className="font-mono text-xs bg-[#F3F4F6] px-1.5 py-0.5 rounded">UniversalRouter</code> or directly via{" "}
            <code className="font-mono text-xs bg-[#F3F4F6] px-1.5 py-0.5 rounded">MeridianV4Factory.swapExactIn(key, zeroForOne, amountIn, minAmountOut)</code>{" "}
            (pass <code className="font-mono text-xs">msg.value = amountIn</code> when buying with Native ETH).
          </li>
          <li>
            <strong className="text-[#0B0D12]">Dynamic anti-snipe fee</strong>: When{" "}
            <code className="font-mono text-xs">antiSnipe == true</code>,{" "}
            <code className="font-mono text-xs">MeridianV4Hook.beforeSwap</code> decays the swap fee from 25% down to{" "}
            <code className="font-mono text-xs">baseFee</code> over the first 60 seconds after launch. Use Uniswap V4{" "}
            <code className="font-mono text-xs">Quoter</code> for exact live quotes.
          </li>
        </ul>

        <SectionHeading id="int-metadata">Token metadata, identities &amp; support</SectionHeading>
        <ul className="list-disc pl-5 space-y-2">
          <li>
            <strong className="text-[#0B0D12]">On-chain metadata</strong>: Each launched ERC-20 exposes standard{" "}
            <code className="font-mono text-xs">name()</code>, <code className="font-mono text-xs">symbol()</code>,{" "}
            <code className="font-mono text-xs">decimals()</code> (18), <code className="font-mono text-xs">totalSupply()</code>,{" "}
            and <code className="font-mono text-xs">imageURI()</code>; social links live in the JSON{" "}
            <code className="font-mono text-xs">socials</code> field on <code className="font-mono text-xs">LaunchRecordV4</code>.
          </li>
          <li>
            <strong className="text-[#0B0D12]">Primary .ink names</strong>: Creator &amp; trader addresses resolve via{" "}
            <code className="font-mono text-xs">@inknameservice/sdk</code> with standard address fallback.
          </li>
          <li>
            <strong className="text-[#0B0D12]">Deep links &amp; integration support</strong>: Link users straight to{" "}
            <code className="font-mono text-xs">https://meridianx.fun/tokens/&#123;tokenAddress&#125;</code>. Need a custom
            webhook, subgraph help, or partner listing? Reach out at{" "}
            <a href="mailto:team@meridianx.fun" className="text-emerald-700 font-semibold hover:underline">
              team@meridianx.fun
            </a>{" "}
            or{" "}
            <a
              href="https://x.com/Meridianfun"
              target="_blank"
              rel="noreferrer"
              className="text-emerald-700 font-semibold hover:underline"
            >
              @Meridianfun
            </a>
            .
          </li>
        </ul>
      </div>
    ),
  },
  {
    slug: "v4-and-stealth",
    group: "Under the hood",
    title: "V4 Hooks, Social Claims & Stealth",
    subtitle: "MERIDIAN's Uniswap V4 hook architecture, CREATE2 salt mining, 72h Social Claims escrow, and EIP-5564 Stealth Registry.",
    toc: [
      { id: "v4-ink-core", label: "Official Ink V4 contracts" },
      { id: "v4-hook-miner", label: "MeridianV4Hook & CREATE2 miner" },
      { id: "stealth-registry", label: "EIP-5564 Stealth Registry" },
      { id: "xstock-baskets", label: "One-Click xStock Baskets" },
    ],
    render: ({ chainId, copied, copy }) => (
      <div className="space-y-5 text-sm sm:text-[15px] leading-relaxed text-[#374151]">
        <Callout title="Status: Live on Ink Mainnet (57073) · 100% Uniswap V4">
          <strong className="text-[#0B0D12]">MERIDIAN V4 Hook, V4 Factory, CREATE2 Deployer, Stealth Registry, and One-Click xStock Basket Router</strong>{" "}
          are deployed live on Ink Mainnet (<code className="font-mono text-xs">57073</code>) and verified on Sourcify (<code className="font-mono text-xs">exact_match</code>).
        </Callout>

        <SectionHeading id="v4-ink-core">MERIDIAN V4 &amp; Official Ink V4 contracts</SectionHeading>
        <p>
          MERIDIAN&apos;s Uniswap V4 contracts are deployed on Ink Mainnet (Chain ID{" "}
          <code className="font-mono text-xs bg-[#F3F4F6] px-1.5 py-0.5 rounded">57073</code>) and wired
          directly to Ink&apos;s official V4 singletons:
        </p>
        <div className="space-y-2.5">
          {[
            ["MeridianV4Factory", "0x7Ad3869AfcDE3b400aB36Ff198f7479063e62830", "Direct PoolManager.unlock() single-sided LP & Native ETH launcher"],
            ["MeridianV4Hook (0x00C0)", "0xf993aF2dB3F7e8214615248BDF731c765e1440c0", "CREATE2-mined dynamic anti-snipe fee & 72h Social Claims hook"],
            ["MeridianBuybackEngine", "0x0Aaf8e4D6748D168995EbC7664470251A6F22769", "Autonomous permissionless $MRDN buyback, staker yield & 0x…dEaD burn engine"],
            ["MeridianXStockBasket", "0xEd98d8adD328Cd311E605C64fFc0f85546A90771", "Atomic 1-tx One-Click xStock Basket router (AI, Index, Frontier Tech)"],
            ["MeridianStealthRegistry", "0xe90EDEB3f0d1c82C9dD31C38Ea6F00516Dd3076E", "EIP-5564 / EIP-6538 stealth meta-address registry & announcer"],
            ["MeridianCreate2Deployer", "0x30f09AfBAB2f7f447f29Bf40d05D3bEB8618954e", "Deterministic CREATE2 deployer for V4 hook permission bitmasks"],
            ["Uniswap V4 PoolManager", "0x360e68faccca8ca495c1b759fd9eee466db9fb32", "Singleton V4 pool ledger & flash accounting"],
            ["Uniswap V4 PositionManager", "0x1b35d13a2e2528f192637f14b05f0dc0e7deb566", "V4 concentrated liquidity NFT position manager"],
            ["Uniswap V4 UniversalRouter", "0x112908dac86e20e7241b0927479ea3bf935d1fa0", "Unified Uniswap V4 swap router on Ink Mainnet"],
            ["Uniswap V4 Quoter", "0x8928074CA1b241D8Ec02815881c1Af11E8bC5219", "Off-chain dynamic hook fee quote simulator"],
          ].map(([label, addr, note]) => (
            <ContractRow
              key={label}
              label={label}
              addr={addr}
              note={note}
              chainId={chainId}
              copied={copied}
              copy={copy}
            />
          ))}
        </div>

        <SectionHeading id="v4-hook-miner">MeridianV4Hook &amp; CREATE2 miner</SectionHeading>
        <ul className="list-disc pl-5 space-y-2">
          <li>
            <strong className="text-[#0B0D12]">Dynamic Anti-Snipe Decay</strong>:{" "}
            <code className="font-mono text-xs bg-[#F3F4F6] px-1.5 py-0.5 rounded">MeridianV4Hook.beforeSwap</code>{" "}
            returns a live decaying fee (25% down to base fee over 60 seconds) with{" "}
            <code className="font-mono text-xs bg-[#F3F4F6] px-1.5 py-0.5 rounded">OVERRIDE_FEE_FLAG (0x400000)</code>.
          </li>
          <li>
            <strong className="text-[#0B0D12]">CREATE2 Permission Bitmask</strong>: Uniswap V4 encodes hook
            permissions in the lower 14 bits of the hook contract address.{" "}
            <code className="font-mono text-xs bg-[#F3F4F6] px-1.5 py-0.5 rounded">mine-v4-hook-salt.ts</code>{" "}
            mines a deterministic salt for{" "}
            <code className="font-mono text-xs bg-[#F3F4F6] px-1.5 py-0.5 rounded">MeridianCreate2Deployer</code>{" "}
            matching <code className="font-mono text-xs bg-[#F3F4F6] px-1.5 py-0.5 rounded">BEFORE_SWAP | AFTER_SWAP (0x00C0)</code>.
          </li>
          <li>
            <strong className="text-[#0B0D12]">72h Social Claims Escrow</strong>: Creators launching with
            an X, Kick, Twitch, or GitHub handle have 72 hours to verify and bind a payout wallet via{" "}
            <Link to="/claims" className="text-emerald-700 font-semibold hover:underline">
              /claims
            </Link>{" "}
            before unclaimed fees sweep to the holders/burn fallback sink.
          </li>
        </ul>

        <SectionHeading id="stealth-registry">EIP-5564 Stealth Registry</SectionHeading>
        <p>
          <code className="font-mono text-xs bg-[#F3F4F6] px-1.5 py-0.5 rounded">MeridianStealthRegistry.sol</code>{" "}
          implements an EIP-5564 / EIP-6538 inspired 66-byte compressed{" "}
          <code className="font-mono text-xs bg-[#F3F4F6] px-1.5 py-0.5 rounded">spending + viewing</code>{" "}
          stealth meta-address registry and atomic ETH / ERC-20 stealth announcer so creators can opt
          into private fee payouts without linking their main wallet on-chain. Try the interactive
          simulator and stealth format previewer at{" "}
          <Link to="/v4" className="text-emerald-700 font-semibold hover:underline">
            /v4
          </Link>
          .
        </p>

        <SectionHeading id="xstock-baskets">One-Click xStock Baskets</SectionHeading>
        <p>
          <code className="font-mono text-xs bg-[#F3F4F6] px-1.5 py-0.5 rounded">MeridianXStockBasket.sol</code>{" "}
          (<code className="font-mono text-xs bg-[#F3F4F6] px-1.5 py-0.5 rounded">0xEd98…0771</code>) enables
          curated on-chain equity baskets — such as the{" "}
          <strong className="text-[#0B0D12]">AI xStock Basket (wNVDAx + wANTx + wPLTRx)</strong>,{" "}
          <strong className="text-[#0B0D12]">US Index Core (wSPYx + wQQQx)</strong>, and{" "}
          <strong className="text-[#0B0D12]">Frontier Tech (wAAPLx + wTSLAx + wSPCXx)</strong> — purchasable
          with Native ETH in a single atomic transaction at{" "}
          <Link to="/baskets" className="text-emerald-700 font-semibold hover:underline">
            /baskets
          </Link>
          .
        </p>
      </div>
    ),
  },
  {
    slug: "security",
    group: "Under the hood",
    title: "Security & Trust",
    subtitle: "What the smart contracts guarantee — and what remains your responsibility.",
    toc: [
      { id: "guarantees", label: "On-chain guarantees" },
      { id: "user-risk", label: "What to verify yourself" },
    ],
    render: () => (
      <div className="space-y-5 text-sm sm:text-[15px] leading-relaxed text-[#374151]">
        <SectionHeading id="guarantees">On-chain guarantees</SectionHeading>
        <ul className="list-disc pl-5 space-y-2">
          <li>
            <strong className="text-[#0B0D12]">Fixed supply forever</strong>: Every{" "}
            <code className="font-mono text-xs bg-[#F3F4F6] px-1.5 py-0.5 rounded">DeepToken</code> mints once in its
            constructor and has no owner, mint, blacklist, or pause function.
          </li>
          <li>
            <strong className="text-[#0B0D12]">Locked initial liquidity</strong>: 100% of the initial supply is seeded
            directly into the pool contract at launch; there is no LP rug function.
          </li>
          <li>
            <strong className="text-[#0B0D12]">Immutable fee configuration</strong>: Trade fee percentage, recipient
            addresses, split basis points, and anti-snipe settings are immutable constructor parameters.
          </li>
        </ul>

        <SectionHeading id="user-risk">What to verify yourself</SectionHeading>
        <p>
          MERIDIAN is permissionless — anyone can deploy a token with any name, symbol, or image. Always verify the
          token contract address, trade fee percentage, anchor pair, and on-chain volume on Ink Explorer before buying.
        </p>
      </div>
    ),
  },
  {
    slug: "roadmap",
    group: "Start",
    title: "Roadmap & MERIDIAN V2",
    subtitle: "MERIDIAN's live milestones on Ink Mainnet and the upcoming V2 protocol, wallet, and terminal stack.",
    toc: [
      { id: "phase-1", label: "Phase 1 · V1 Suite (Live)" },
      { id: "phase-2-v2", label: "Phase 2 · MERIDIAN V2" },
      { id: "phase-3-wallet", label: "Phase 3 · Wallet & Scale" },
    ],
    render: () => (
      <div className="space-y-5 text-sm sm:text-[15px] leading-relaxed text-[#374151]">
        <Callout title="Live on Ink Mainnet · 100% Open Source">
          <strong className="text-[#0B0D12]">$MRDN</strong> (<code className="font-mono text-xs bg-[#F3F4F6] px-1.5 py-0.5 rounded text-[#0B0D12]">0xe7d9…37E6</code>) and the full MERIDIAN V1 DeFi suite are live on Ink Mainnet. All V2 upgrades are 100% backward-compatible with existing V1 pools and stakers.
        </Callout>

        <SectionHeading id="phase-1">Phase 1 · Core DeFi Suite &amp; $MRDN Flywheel (Live)</SectionHeading>
        <ul className="list-disc pl-5 space-y-2">
          <li>
            <strong className="text-[#0B0D12]">Permissionless Uniswap V4 Launchpad</strong>: 26+ live V4 pools launched with $0 upfront LP, permanently locked LP NFTs, 80% creator fee share, and 32+ verified quote pairs (ETH, USDC, Ink-native assets, and 13 tokenized xStocks).
          </li>
          <li>
            <strong className="text-[#0B0D12]">$MRDN Staking, Burn &amp; Live Flywheel</strong>: On-chain staking (<code className="font-mono text-xs">/stake</code>), permanent burn sink (<code className="font-mono text-xs">0x0000…dEaD</code>), live flywheel dashboard (<code className="font-mono text-xs">/flywheel</code>), and real-time protocol analytics (<code className="font-mono text-xs">/analytics</code>).
          </li>
          <li>
            <strong className="text-[#0B0D12]">Full Trading Hub</strong>: Concentrated V4 LP manager (<code className="font-mono text-xs">/pools</code>), 16-chain cross-chain bridge (<code className="font-mono text-xs">/bridge</code>), leveraged xStock vaults (<code className="font-mono text-xs">/deepx</code>), on-chain tools (<code className="font-mono text-xs">/tools</code>), and the 235+ market Obsidian Perps cockpit (<code className="font-mono text-xs">/perps</code>, up to 40× leverage).
          </li>
          <li>
            <strong className="text-[#0B0D12]">MERIDIAN Wallet v0.1 (Chrome MV3)</strong>: Open-source non-custodial Ink &amp; EVM browser wallet with AES-256-GCM encrypted vault, EIP-6963 dApp provider, xStocks portfolio, and native Ink V4 swaps.
          </li>
        </ul>

        <SectionHeading id="phase-2-v2">Phase 2 · MERIDIAN V2 Protocol &amp; Pro Terminal (In Progress)</SectionHeading>
        <ul className="list-disc pl-5 space-y-2">
          <li>
            <strong className="text-[#0B0D12]">Uniswap V4 Dual-Engine &amp; Custom Hook (MeridianV4Hook)</strong>: Native Uniswap V4 pool launches on Ink with programmatic dynamic anti-snipe fees (10% → 1%), lower gas via Singleton PoolManager, and native ETH liquidity — while preserving all existing V4 pools.
          </li>
          <li>
            <strong className="text-[#0B0D12]">Autonomous Buyback &amp; Burn Engine</strong>: Automated on-chain fee routing to market-buy $MRDN, stream yield to stakers, and permanently burn supply without manual sweeps.
          </li>
          <li>
            <strong className="text-[#0B0D12]">Next-Gen Uniswap V4 Pools Directory</strong>: Unified all-Ink LP discovery table with 48h sparklines, Fees/Liquidity efficiency metrics, xStock filters, and 1-click liquidity management.
          </li>
          <li>
            <strong className="text-[#0B0D12]">MERIDIAN PRO Ink Terminal (Private Beta → Public)</strong>: Standalone Obsidian trench terminal (<code className="font-mono text-xs">pro.meridianx.fun</code>) covering all Ink DEX pools with 3-column live Pulse, 1-click ETH Quick-Buy, and unified trader portfolio.
          </li>
        </ul>

        <SectionHeading id="phase-3-wallet">Phase 3 · Private Balance, xStock Baskets &amp; Social Launches (Upcoming)</SectionHeading>
        <ul className="list-disc pl-5 space-y-2">
          <li>
            <strong className="text-[#0B0D12]">MERIDIAN Wallet Private Balance (ZK Shielded Pool)</strong>: Built-in shielded ETH, USDC &amp; $MRDN balances with relayer-backed private sends and private Ink swaps — plus Chrome Web Store release.
          </li>
          <li>
            <strong className="text-[#0B0D12]">One-Click xStock Baskets</strong>: Curated on-chain equity baskets (such as AI xStock Basket: wNVDAx + wMSFTx + wGOOGLx) purchasable in a single transaction.
          </li>
          <li>
            <strong className="text-[#0B0D12]">Social Launches, Verified Creators &amp; Staker Tiers</strong>: Deploy pools directly via X (@Meridianfun) &amp; Telegram, on-chain dev-buy locks/vesting, Community Takeover (CTO) fee governance, and Bronze-to-Obsidian $MRDN staker perks.
          </li>
        </ul>
      </div>
    ),
  },
];

export function DocsPage() {
  const { slug } = useParams<{ slug?: string }>();
  const navigate = useNavigate();
  const { deployment } = useDeployment();
  const { selectedChainId } = useWallet();
  const [copied, setCopied] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const activeIndex = Math.max(
    0,
    DOC_PAGES.findIndex((p) => p.slug === (slug || "overview"))
  );
  const activePage = DOC_PAGES[activeIndex];
  const prevPage = activeIndex > 0 ? DOC_PAGES[activeIndex - 1] : null;
  const nextPage = activeIndex < DOC_PAGES.length - 1 ? DOC_PAGES[activeIndex + 1] : null;

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
    setMobileMenuOpen(false);
  }, [activePage.slug]);

  const copy = (key: string, val: string) => {
    navigator.clipboard.writeText(val);
    setCopied(key);
    setTimeout(() => setCopied(null), 1500);
  };

  const factoryAddr = deployment?.deepFactory ?? "0x7c504193ce1aC4Ae4C54187CB7ce526c135c88bc";
  const vaultFactoryAddr = deployment?.deepXVaultFactory ?? "0x0F1D4C1C5920F957E4e3927568A74F7BCDEB3208";

  return (
    <main className="w-full max-w-6xl mx-auto px-4 sm:px-6 pt-8 pb-16">
      {/* Mobile Section Dropdown */}
      <div className="lg:hidden mb-6">
        <button
          type="button"
          onClick={() => setMobileMenuOpen((v) => !v)}
          className="w-full flex items-center justify-between px-4 py-3 rounded-2xl bg-white border border-[#E2E4EA] text-sm font-semibold text-[#0B0D12]"
        >
          <span className="inline-flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-emerald-700" />
            <span>
              {activePage.group} / {activePage.title}
            </span>
          </span>
          <ChevronDown className={`w-4 h-4 text-[#525866] transition ${mobileMenuOpen ? "rotate-180" : ""}`} />
        </button>

        {mobileMenuOpen && (
          <div className="mt-2 rounded-2xl bg-white border border-[#E2E4EA] p-4 shadow-lg space-y-4">
            {DOC_GROUPS.map((group) => (
              <div key={group} className="space-y-1.5">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#8A909E] px-2">{group}</div>
                {DOC_PAGES.filter((p) => p.group === group).map((p) => (
                  <button
                    key={p.slug}
                    type="button"
                    onClick={() => navigate(p.slug === "overview" ? "/docs" : `/docs/${p.slug}`)}
                    className={`w-full text-left px-2.5 py-1.5 rounded-lg text-sm transition ${
                      p.slug === activePage.slug
                        ? "bg-[#0B0D12] text-white font-semibold"
                        : "text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#0B0D12]"
                    }`}
                  >
                    {p.title}
                  </button>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 3-Column Editorial Docs Layout (matching unseen.money/docs) */}
      <div className="grid grid-cols-1 lg:grid-cols-[220px_minmax(0,1fr)_190px] gap-10 items-start">
        {/* Left Sidebar Navigation */}
        <aside className="hidden lg:block sticky top-24 space-y-6 pr-2">
          {DOC_GROUPS.map((group) => (
            <div key={group} className="space-y-1">
              <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#8A909E] px-2.5 pb-1">
                {group}
              </div>
              {DOC_PAGES.filter((p) => p.group === group).map((p) => {
                const isActive = p.slug === activePage.slug;
                return (
                  <Link
                    key={p.slug}
                    to={p.slug === "overview" ? "/docs" : `/docs/${p.slug}`}
                    className={`block px-2.5 py-1.5 rounded-lg text-[13px] transition ${
                      isActive
                        ? "bg-[#0B0D12] text-white font-semibold"
                        : "text-[#525866] hover:text-[#0B0D12] hover:bg-black/[0.04]"
                    }`}
                  >
                    {p.title}
                  </Link>
                );
              })}
            </div>
          ))}
        </aside>

        {/* Center Prose Column */}
        <article className="min-w-0 space-y-6">
          <header className="space-y-2.5 pb-6 border-b border-[#ECEEF2]">
            <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-emerald-700">
              {activePage.group}
            </div>
            <h1 className="font-serif text-4xl sm:text-5xl text-[#0B0D12] leading-[1.08]">{activePage.title}</h1>
            <p className="text-sm sm:text-base text-[#525866] leading-relaxed">{activePage.subtitle}</p>
          </header>

          <div>
            {activePage.render({
              factoryAddr,
              vaultFactoryAddr,
              chainId: selectedChainId,
              copied,
              copy,
            })}
          </div>

          {/* Prev / Next Navigation Cards */}
          <nav
            aria-label="Pagination"
            className="pt-8 mt-8 border-t border-[#ECEEF2] grid grid-cols-1 sm:grid-cols-2 gap-3"
          >
            {prevPage ? (
              <Link
                to={prevPage.slug === "overview" ? "/docs" : `/docs/${prevPage.slug}`}
                className="group rounded-2xl bg-white border border-[#E2E4EA] hover:border-[#0B0D12]/30 p-4 transition flex flex-col gap-1"
              >
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#6B7280]">
                  <ArrowLeft className="w-3 h-3" /> Previous
                </span>
                <span className="text-sm font-semibold text-[#0B0D12] group-hover:text-emerald-700 transition">
                  {prevPage.title}
                </span>
              </Link>
            ) : (
              <div />
            )}
            {nextPage ? (
              <Link
                to={`/docs/${nextPage.slug}`}
                className="group rounded-2xl bg-white border border-[#E2E4EA] hover:border-[#0B0D12]/30 p-4 transition flex flex-col items-end gap-1 text-right"
              >
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#6B7280]">
                  Next <ArrowRight className="w-3 h-3" />
                </span>
                <span className="text-sm font-semibold text-[#0B0D12] group-hover:text-emerald-700 transition">
                  {nextPage.title}
                </span>
              </Link>
            ) : (
              <div />
            )}
          </nav>
        </article>

        {/* Right Sticky "On this page" TOC */}
        <aside className="hidden lg:block sticky top-24 space-y-2.5 pl-4 border-l border-[#ECEEF2]">
          <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#8A909E]">On this page</div>
          <ul className="space-y-2 text-xs">
            {activePage.toc.map((item) => (
              <li key={item.id}>
                <a
                  href={`#${item.id}`}
                  className="text-[#525866] hover:text-[#0B0D12] transition block leading-snug"
                >
                  {item.label}
                </a>
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </main>
  );
}
