import { Link } from "react-router-dom";
import {
  ArrowUpRight,
  CheckCircle2,
  Download,
  ExternalLink,
  Globe,
  KeyRound,
  Layers,
  Lock,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";

const CWS_ID = "dngpnejdfnofmkkcpfjhbgoflhheema";
const CWS_URL = `https://chromewebstore.google.com/detail/${CWS_ID}`;
const ZIP_URL = "/downloads/meridian-wallet-v0.1.0.zip";

const MOCK_ASSETS = [
  { symbol: "ETH", name: "Ethereum · Ink", logo: "/logos/eth.png", balance: "2.480 ETH", usd: "$8,432.00", change: "+3.4%", darkBg: true },
  { symbol: "wNVDAx", name: "NVIDIA xStock", logo: "/logos/nvda.svg", balance: "42.00", usd: "$5,964.00", change: "+4.2%", darkBg: false },
  { symbol: "wSPYx", name: "S&P 500 xStock", logo: "/logos/wspyx.png", balance: "11.50", usd: "$6,923.00", change: "+1.1%", darkBg: false },
  { symbol: "wTSLAx", name: "Tesla xStock", logo: "/logos/tsla.svg", balance: "6.40", usd: "$2,816.00", change: "+2.8%", darkBg: false },
  { symbol: "USDC", name: "USD Coin · Ink", logo: "/logos/usdc.png", balance: "707.18", usd: "$707.18", change: "0.0%", darkBg: false },
];

const FEATURES = [
  {
    icon: Lock,
    title: "AES-256-GCM Local Vault",
    desc: "Private keys and recovery phrases stay encrypted locally inside your browser storage. Never sent to any server.",
  },
  {
    icon: Zap,
    title: "Native Ink Swaps",
    desc: "Quote and swap ETH, USDC, MRDN, and Ink-native xStocks directly on Ink Mainnet (Chain ID 57073).",
  },
  {
    icon: Layers,
    title: "EIP-6963 & EIP-1193 Ready",
    desc: "Auto-discovered by meridianx.fun and any EVM dApp with explicit per-transaction confirmation.",
  },
  {
    icon: ShieldCheck,
    title: "100% Open Source",
    desc: "Minimal Manifest V3 permissions, zero telemetry, and full public source code on GitHub.",
  },
];

const INSTALL_STEPS = [
  {
    step: "01",
    title: "Download & Unzip",
    desc: "Download meridian-wallet-v0.1.0.zip and extract it into a folder on your computer.",
  },
  {
    step: "02",
    title: "Open Extensions",
    desc: "Navigate to chrome://extensions (works on Chrome, Brave, Edge, and Arc) and toggle Developer mode on.",
  },
  {
    step: "03",
    title: "Load Unpacked",
    desc: "Click Load unpacked, select the extracted folder containing manifest.json, and pin MERIDIAN Wallet.",
  },
];

export function WalletPage() {
  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-12">
      {/* Hero */}
      <section className="rounded-3xl bg-white dark:bg-[#0E1117] border border-[#E2E4EA] dark:border-white/10 p-6 sm:p-10 shadow-xs overflow-hidden relative">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-700 dark:text-emerald-400 text-[11px] font-mono font-semibold uppercase tracking-wider">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              v0.1.0 · Manifest V3 · Ink Mainnet & EVM
            </div>

            <div className="space-y-3">
              <h1 className="font-serif text-4xl sm:text-5xl tracking-tight text-[#0B0D12] dark:text-white leading-[1.06]">
                MERIDIAN Wallet
                <span className="block text-emerald-600 dark:text-emerald-400">Built for Ink & xStocks.</span>
              </h1>
              <p className="text-sm sm:text-base text-[#525866] dark:text-slate-300 max-w-xl leading-relaxed">
                Non-custodial browser wallet engineered for Ink Mainnet (Chain ID 57073). Manage ETH, USDC, MRDN, and
                tokenized xStocks with AES-256-GCM local encryption, native Ink swaps, and instant EIP-6963 dApp
                connectivity.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <a
                href={ZIP_URL}
                download="meridian-wallet-v0.1.0.zip"
                className="swiss-btn-primary inline-flex items-center gap-2 px-5 py-3 rounded-full text-xs sm:text-sm font-semibold shadow-sm"
              >
                <Download className="w-4 h-4" />
                Download Extension (.zip · 315 KB)
              </a>

              <a
                href={CWS_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-full bg-white dark:bg-white/5 border border-[#E2E4EA] dark:border-white/15 hover:border-emerald-500/50 text-xs sm:text-sm font-semibold text-[#0B0D12] dark:text-white transition"
              >
                <Globe className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                Chrome Web Store
                <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-mono">
                  In Review
                </span>
                <ExternalLink className="w-3.5 h-3.5 opacity-60" />
              </a>
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#646B7D] dark:text-slate-400 pt-1">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Chrome · Brave · Edge · Arc
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Zero tracking or analytics
              </span>
              <a
                href="https://github.com/meridianxfun/meridian/tree/main/extension"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[#0B0D12] dark:text-white font-medium hover:text-emerald-600 transition"
              >
                Inspect source <ArrowUpRight className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>

          {/* Interactive-style Wallet Popup Preview */}
          <div className="lg:col-span-5">
            <div className="rounded-3xl bg-[#0B0D12] text-white border border-white/10 p-5 shadow-2xl space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center">
                    <img src="/favicon.svg" alt="MERIDIAN" className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-xs font-bold tracking-wide">MERIDIAN Wallet</div>
                    <div className="text-[10px] font-mono text-slate-400">0xDbd2…f171</div>
                  </div>
                </div>
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-mono text-emerald-300">
                  <img src="/logos/ink.svg" alt="Ink" className="w-3.5 h-3.5 rounded-full" />
                  Ink Mainnet
                </div>
              </div>

              <div className="rounded-2xl bg-gradient-to-br from-emerald-500/15 via-white/[0.04] to-transparent border border-white/10 p-4 space-y-2">
                <div className="text-[10px] font-mono uppercase tracking-widest text-slate-400">Total Portfolio</div>
                <div className="flex items-baseline justify-between">
                  <span className="text-2xl font-bold tracking-tight">$24,842.18</span>
                  <span className="text-xs font-mono text-emerald-400">+$684.12 (+2.83%)</span>
                </div>
                <div className="grid grid-cols-3 gap-2 pt-2">
                  {["Send", "Swap", "Receive"].map((act) => (
                    <div
                      key={act}
                      className="text-center py-1.5 rounded-xl bg-white/10 text-[11px] font-semibold text-white/90"
                    >
                      {act}
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                {MOCK_ASSETS.map((a) => (
                  <div
                    key={a.symbol}
                    className="flex items-center justify-between px-3 py-2 rounded-xl bg-white/[0.04] border border-white/[0.06]"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-7 h-7 rounded-full flex items-center justify-center overflow-hidden border border-white/15 shrink-0 ${
                          a.darkBg ? "bg-[#0B0E14]" : "bg-white"
                        }`}
                      >
                        <img src={a.logo} alt={a.symbol} className="w-5 h-5 object-contain" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">{a.symbol}</div>
                        <div className="text-[10px] text-slate-400 truncate">{a.name}</div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xs font-semibold font-mono">{a.usd}</div>
                      <div className="text-[10px] font-mono text-emerald-400">{a.change}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Feature Grid */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {FEATURES.map(({ icon: Icon, title, desc }) => (
          <div
            key={title}
            className="rounded-2xl bg-white dark:bg-[#0E1117] border border-[#E2E4EA] dark:border-white/10 p-5 space-y-2.5"
          >
            <div className="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
              <Icon className="w-4 h-4" />
            </div>
            <h2 className="text-sm font-bold text-[#0B0D12] dark:text-white">{title}</h2>
            <p className="text-xs text-[#525866] dark:text-slate-400 leading-relaxed">{desc}</p>
          </div>
        ))}
      </section>

      {/* 3-Step Manual Install Guide */}
      <section className="rounded-3xl bg-white dark:bg-[#0E1117] border border-[#E2E4EA] dark:border-white/10 p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <div className="text-[11px] font-mono font-bold uppercase tracking-widest text-emerald-600 dark:text-emerald-400">
              Instant Install (While Chrome Web Store Reviews)
            </div>
            <h2 className="font-serif text-2xl sm:text-3xl text-[#0B0D12] dark:text-white mt-1">
              Install in 30 seconds on Chrome, Brave, Edge, or Arc
            </h2>
          </div>
          <a
            href={ZIP_URL}
            download="meridian-wallet-v0.1.0.zip"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
          >
            <Download className="w-3.5 h-3.5" /> meridian-wallet-v0.1.0.zip
          </a>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {INSTALL_STEPS.map((s) => (
            <div
              key={s.step}
              className="rounded-2xl bg-[#FAFAF8] dark:bg-white/[0.03] border border-[#E6E7EC] dark:border-white/10 p-5 space-y-2"
            >
              <div className="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400">STEP {s.step}</div>
              <h3 className="text-sm font-bold text-[#0B0D12] dark:text-white">{s.title}</h3>
              <p className="text-xs text-[#525866] dark:text-slate-400 leading-relaxed">{s.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Security & Verification Footer Card */}
      <section className="rounded-3xl bg-[#0B0D12] text-white border border-white/10 p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <div className="inline-flex items-center gap-2 text-xs font-mono text-emerald-400">
            <KeyRound className="w-4 h-4" /> Non-Custodial · Auditable · Privacy-First
          </div>
          <h2 className="font-serif text-2xl">Verify every line before you install.</h2>
          <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
            Chrome Web Store Item ID <span className="font-mono text-white">{CWS_ID}</span>. The exact build shipped in
            this package is open source under MIT license in{" "}
            <span className="font-mono text-white">meridianxfun/meridian</span>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <a
            href="https://github.com/meridianxfun/meridian/tree/main/extension"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-white text-[#0B0D12] text-xs font-semibold hover:bg-emerald-50 transition"
          >
            <Sparkles className="w-3.5 h-3.5" /> View on GitHub
          </a>
          <Link
            to="/privacy"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-white/10 border border-white/15 text-xs font-semibold text-white hover:bg-white/15 transition"
          >
            Privacy Policy
          </Link>
        </div>
      </section>
    </div>
  );
}
