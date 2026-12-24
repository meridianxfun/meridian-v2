export interface StockMeta {
  symbol: string;
  xSymbol?: string;
  name: string;
  color: string;
  bg: string;
  priceUsd: number;
  decimals?: number;
  category?: "stock" | "crypto";
  logo?: string;
  logoPad?: boolean;
  isNew?: boolean;
}

export const STOCK_META: Record<string, StockMeta> = {
  // Top Crypto & >= $10M Market Cap Ink Tokens
  ETH: { symbol: "ETH", xSymbol: "ETH", name: "Ethereum (Native ETH)", color: "#627eea", bg: "#12182b", priceUsd: 2500, decimals: 18, category: "crypto", logo: "/logos/eth.png" },
  USDC: { symbol: "USDC", xSymbol: "USDC", name: "USD Coin", color: "#2775ca", bg: "#0c1f3a", priceUsd: 1, decimals: 6, category: "crypto", logo: "/logos/usdc.png" },
  USDT0: { symbol: "USDT0", xSymbol: "USDT0", name: "Tether USD0", color: "#26a17b", bg: "#0b241d", priceUsd: 1, decimals: 6, category: "crypto", logo: "/logos/usdt0.svg" },
  KBTC: { symbol: "KBTC", xSymbol: "kBTC", name: "Kraken Wrapped BTC", color: "#f7931a", bg: "#2b1906", priceUsd: 45018, decimals: 8, category: "crypto", logo: "/logos/kbtc.png" },
  WEETH: { symbol: "WEETH", xSymbol: "weETH", name: "Wrapped eETH", color: "#6366f1", bg: "#161630", priceUsd: 1554, decimals: 18, category: "crypto", logo: "/logos/weeth.png" },
  EZETH: { symbol: "EZETH", xSymbol: "ezETH", name: "Renzo Restaked ETH", color: "#84cc16", bg: "#182608", priceUsd: 1501, decimals: 18, category: "crypto", logo: "/logos/ezeth.png" },
  RSETH: { symbol: "RSETH", xSymbol: "rsETH", name: "Kelp Restaked ETH", color: "#14b8a6", bg: "#0a2522", priceUsd: 1516, decimals: 18, category: "crypto", logo: "/logos/rseth.png" },
  LINK: { symbol: "LINK", xSymbol: "LINK", name: "Chainlink", color: "#375bd2", bg: "#0f1938", priceUsd: 7.33, decimals: 18, category: "crypto", logo: "/logos/link.png" },
  XAUT0: { symbol: "XAUT0", xSymbol: "XAUt0", name: "Tether Gold", color: "#eab308", bg: "#2a2007", priceUsd: 3659, decimals: 6, category: "crypto", logo: "/logos/xaut0.png" },
  RLUSD: { symbol: "RLUSD", xSymbol: "RLUSD", name: "Ripple USD", color: "#0284c7", bg: "#0a2033", priceUsd: 1, decimals: 18, category: "crypto", logo: "/logos/rlusd.png" },
  USDG: { symbol: "USDG", xSymbol: "USDG", name: "Global Dollar", color: "#10b981", bg: "#09241b", priceUsd: 1, decimals: 6, category: "crypto", logo: "/logos/usdg.png" },
  PYUSD: { symbol: "PYUSD", xSymbol: "PYUSD", name: "PayPal USD", color: "#0070ba", bg: "#0a1c33", priceUsd: 1, decimals: 6, category: "crypto", logo: "/logos/pyusd.png" },
  GHO: { symbol: "GHO", xSymbol: "GHO", name: "Aave GHO", color: "#a855f7", bg: "#221033", priceUsd: 1, decimals: 18, category: "crypto", logo: "/logos/gho.png" },
  EURC: { symbol: "EURC", xSymbol: "EURC", name: "Circle Euro", color: "#2563eb", bg: "#0e1a36", priceUsd: 1.07, decimals: 6, category: "crypto", logo: "/logos/eurc.png" },
  SOLVBTC: { symbol: "SOLVBTC", xSymbol: "SolvBTC", name: "Solv Protocol BTC", color: "#a855f7", bg: "#1f1030", priceUsd: 44998, decimals: 18, category: "crypto", logo: "/logos/solvbtc.png" },
  WFRAX: { symbol: "WFRAX", xSymbol: "wFRAX", name: "Wrapped FRAX", color: "#111827", bg: "#1f2937", priceUsd: 0.29, decimals: 18, category: "crypto", logo: "/logos/wfrax.png" },

  // Official DEX-Tradeable Wrapped Ink xStocks & Equity ETFs (13)
  NVDA: { symbol: "NVDA", xSymbol: "wNVDAx", name: "NVIDIA", color: "#76b900", bg: "#142605", priceUsd: 136.57, decimals: 18, category: "stock", logo: "/logos/nvda.svg" },
  AAPL: { symbol: "AAPL", xSymbol: "wAAPLx", name: "Apple", color: "#e5e7eb", bg: "#1f2428", priceUsd: 329.82, decimals: 18, category: "stock", logo: "/logos/aapl.svg" },
  TSLA: { symbol: "TSLA", xSymbol: "wTSLAx", name: "Tesla", color: "#ef4444", bg: "#2b0d0e", priceUsd: 375.74, decimals: 18, category: "stock", logo: "/logos/tsla.svg" },
  MSFT: { symbol: "MSFT", xSymbol: "wMSFTx", name: "Microsoft", color: "#38bdf8", bg: "#0c2233", priceUsd: 418, decimals: 18, category: "stock", logo: "/logos/msft.svg" },
  COIN: { symbol: "COIN", xSymbol: "COINx", name: "Coinbase", color: "#3b82f6", bg: "#0c1b3a", priceUsd: 264, decimals: 18, category: "stock", logo: "/logos/coin.svg" },
  GOOGL: { symbol: "GOOGL", xSymbol: "wGOOGLx", name: "Alphabet", color: "#facc15", bg: "#292107", priceUsd: 176, decimals: 18, category: "stock", logo: "/logos/googl.svg" },
  PLTR: { symbol: "PLTR", xSymbol: "wPLTRx", name: "Palantir", color: "#cbd5e1", bg: "#1b2028", priceUsd: 193.28, decimals: 18, category: "stock", logo: "/logos/pltr.svg" },
  SPCX: { symbol: "SPCX", xSymbol: "wSPCXx", name: "SpaceX", color: "#93c5fd", bg: "#0a111f", priceUsd: 151.18, decimals: 18, category: "stock", logo: "/logos/spcx.svg", logoPad: true },
  MSTR: { symbol: "MSTR", xSymbol: "wMSTRx", name: "Strategy", color: "#f97316", bg: "#2e1607", priceUsd: 58.38, decimals: 18, category: "stock", logo: "/logos/mstr.svg" },
  ANT: { symbol: "ANT", xSymbol: "wANTx", name: "Anthropic", color: "#d97706", bg: "#261a08", priceUsd: 137.43, decimals: 18, category: "stock", logo: "/logos/antx.png" },
  SNDK: { symbol: "SNDK", xSymbol: "SNDKx", name: "Sandisk", color: "#dc2626", bg: "#2b0d0e", priceUsd: 94, decimals: 18, category: "stock", logo: "/logos/sndkx.png" },
  SPY: { symbol: "SPY", xSymbol: "wSPYx", name: "S&P 500 ETF", color: "#16a34a", bg: "#0a2514", priceUsd: 706, decimals: 18, category: "stock", logo: "/logos/wspyx.png" },
  QQQ: { symbol: "QQQ", xSymbol: "wQQQx", name: "Nasdaq-100 ETF", color: "#2563eb", bg: "#0c1b3a", priceUsd: 647, decimals: 18, category: "stock", logo: "/logos/wqqqx.png" },
  AMZN: { symbol: "AMZN", xSymbol: "AMZNx", name: "Amazon", color: "#ff9900", bg: "#2b1c07", priceUsd: 215, decimals: 18, category: "stock", logo: "/logos/amzn.svg" },
  CRCL: { symbol: "CRCL", xSymbol: "CRCLx", name: "Circle", color: "#0ea5e9", bg: "#0a1f33", priceUsd: 95, decimals: 18, category: "stock", logo: "/logos/crcl.png" },
  NFLX: { symbol: "NFLX", xSymbol: "wNFLXx", name: "Netflix", color: "#e50914", bg: "#29080a", priceUsd: 607.70, decimals: 18, category: "stock", logo: "/logos/nflx.svg", logoPad: true },
  RDDT: { symbol: "RDDT", xSymbol: "wRDDTx", name: "Reddit", color: "#ff4500", bg: "#2b1106", priceUsd: 128.60, decimals: 18, category: "stock", isNew: true },
  GME: { symbol: "GME", xSymbol: "wGMEx", name: "GameStop", color: "#ef4444", bg: "#26090b", priceUsd: 19.04, decimals: 18, category: "stock", isNew: true },
  MCD: { symbol: "MCD", xSymbol: "wMCDx", name: "McDonald's", color: "#facc15", bg: "#291d05", priceUsd: 288.84, decimals: 18, category: "stock", isNew: true },
  AMD: { symbol: "AMD", xSymbol: "AMDx", name: "AMD", color: "#111827", bg: "#1f2937", priceUsd: 118, decimals: 18, category: "stock", logo: "/logos/amd.svg", logoPad: true },
  PYPL: { symbol: "PYPL", xSymbol: "PYPLx", name: "PayPal", color: "#0070ba", bg: "#0c1b3a", priceUsd: 55, decimals: 18, category: "stock", logo: "/logos/pyplx.png" },
  MRNA: { symbol: "MRNA", xSymbol: "MRNAx", name: "Moderna", color: "#2563eb", bg: "#0f1c3a", priceUsd: 220, decimals: 18, category: "stock", logo: "/logos/mrnax.webp" },
  OKLO: { symbol: "OKLO", xSymbol: "OKLOx", name: "Oklo", color: "#10b981", bg: "#09241b", priceUsd: 18, decimals: 18, category: "stock", logo: "/logos/oklox.png" },
  XLE: { symbol: "XLE", xSymbol: "XLEx", name: "Energy SPDR", color: "#f59e0b", bg: "#291c07", priceUsd: 57, decimals: 18, category: "stock", logo: "/logos/xlex.png" },
  HIMS: { symbol: "HIMS", xSymbol: "HIMSx", name: "Hims & Hers", color: "#d6b898", bg: "#2a2016", priceUsd: 32, decimals: 18, category: "stock", logo: "/logos/hims.svg" },
  AMC: { symbol: "AMC", xSymbol: "AMCx", name: "AMC Entertainment", color: "#dc2626", bg: "#2c0a0b", priceUsd: 5, decimals: 18, category: "stock", logo: "/logos/amc.svg" },
  MNST: { symbol: "MNST", xSymbol: "MNSTx", name: "Monster", color: "#84cc16", bg: "#0a0d08", priceUsd: 54, decimals: 18, category: "stock", logo: "/logos/mnst.png", logoPad: true, isNew: true },
  CMG: { symbol: "CMG", xSymbol: "CMGx", name: "Chipotle", color: "#c2410c", bg: "#2a1207", priceUsd: 61, decimals: 18, category: "stock", logo: "/logos/cmg.svg", isNew: true },
  SBUX: { symbol: "SBUX", xSymbol: "SBUXx", name: "Starbucks", color: "#10b981", bg: "#06261a", priceUsd: 98, decimals: 18, category: "stock", logo: "/logos/sbux.svg", isNew: true },
  DPZ: { symbol: "DPZ", xSymbol: "DPZx", name: "Domino's", color: "#60a5fa", bg: "#0b1c36", priceUsd: 445, decimals: 18, category: "stock", logo: "/logos/dpz.svg", isNew: true },
  PEP: { symbol: "PEP", xSymbol: "PEPx", name: "PepsiCo", color: "#38bdf8", bg: "#0a1f36", priceUsd: 162, decimals: 18, category: "stock", logo: "/logos/pep.svg", isNew: true },
  KO: { symbol: "KO", xSymbol: "KOx", name: "Coca-Cola", color: "#f87171", bg: "#2e0b0c", priceUsd: 64, decimals: 18, category: "stock", logo: "/logos/ko.svg", isNew: true },
  DASH: { symbol: "DASH", xSymbol: "DASHx", name: "DoorDash", color: "#fb7185", bg: "#2e0c14", priceUsd: 172, decimals: 18, category: "stock", logo: "/logos/dash.svg", isNew: true },
  AI: { symbol: "AI", xSymbol: "AI", name: "AI Nexus", color: "#a78bfa", bg: "#101016", priceUsd: 135, decimals: 18, category: "stock", logo: "/logos/ai.png", logoPad: true },
  QUOTRON: { symbol: "QUOTRON", xSymbol: "QUOTRON", name: "QUOTRONS", color: "#10b981", bg: "#0B0D12", priceUsd: 2500, decimals: 18, category: "crypto", logo: "/logos/quotron.png", isNew: true },
  WIRED: { symbol: "WIRED", xSymbol: "WIRED", name: "WIRED", color: "#34d399", bg: "#0B0D12", priceUsd: 3565, decimals: 18, category: "crypto", logo: "/logos/wired.png", isNew: true },
  BEAST: { symbol: "BEAST", xSymbol: "BEAST", name: "Kraken Mascot", color: "#7c3aed", bg: "#130b24", priceUsd: 0.002485, decimals: 18, category: "crypto", logo: "/logos/beast.png", isNew: true },
};

export const NEW_STOCKS = ["MNST", "CMG", "SBUX", "DPZ", "PEP", "KO", "DASH"];
export const FEATURED_STOCKS = ["AAPL", "NVDA", "TSLA", "MSFT", "COIN", "GOOGL", "PLTR", "SPCX"];

export function getStockMeta(symbol: string): StockMeta {
  return (
    STOCK_META[symbol.toUpperCase()] ?? {
      symbol: symbol.toUpperCase(),
      xSymbol: symbol.toUpperCase(),
      name: symbol.toUpperCase(),
      color: "#22c55e",
      bg: "#0b2414",
      priceUsd: 100,
      decimals: 18,
      category: "stock",
    }
  );
}

export function getPairTicker(symbol: string): string {
  const m = getStockMeta(symbol);
  return m.xSymbol ?? `${m.symbol}x`;
}

export function getAnchorDecimals(symbol: string): number {
  return getStockMeta(symbol).decimals ?? 18;
}
