import { ethers, network } from "hardhat";
import * as fs from "fs";
import * as path from "path";

const FACTORY_ADDR = "0x72358Cf32115e7a2897472AEcAe4DA6e3cdE2fdd";

interface PairSpec {
  symbol: string;
  xSymbol: string;
  name: string;
  address: string;
  decimals: number;
  priceUsd: number;
  category: "stock" | "crypto";
  logo: string;
  virtualUsd: number;
}

const NEW_PAIRS: PairSpec[] = [
  // New Ink xStocks & Equity ETFs
  { symbol: "ANT", xSymbol: "ANTx", name: "Anthropic xStock", address: "0x909369940f22dC1c143aC78753A33f41597138B1", decimals: 18, priceUsd: 134, category: "stock", logo: "/logos/antx.png", virtualUsd: 60000 },
  { symbol: "SNDK", xSymbol: "SNDKx", name: "Sandisk xStock", address: "0xb63EFBc28860c8097e341DE1fCF59456161E9D98", decimals: 18, priceUsd: 94, category: "stock", logo: "/logos/sndkx.png", virtualUsd: 60000 },
  { symbol: "SPY", xSymbol: "wSPYx", name: "S&P 500 ETF xStock", address: "0xE7E553Cd128F0011777323A0b44a7b96EA1CB540", decimals: 18, priceUsd: 706, category: "stock", logo: "/logos/wspyx.png", virtualUsd: 65000 },
  { symbol: "QQQ", xSymbol: "wQQQx", name: "Nasdaq-100 ETF xStock", address: "0x4C1AE29c159838fC1b224636E28E086EB69101f7", decimals: 18, priceUsd: 647, category: "stock", logo: "/logos/wqqqx.png", virtualUsd: 65000 },
  { symbol: "AMZN", xSymbol: "AMZNx", name: "Amazon xStock", address: "0x3557Ba345B01EFa20A1bdDC61F573BFD87195081", decimals: 18, priceUsd: 215, category: "stock", logo: "/logos/amzn.svg", virtualUsd: 65000 },
  { symbol: "CRCL", xSymbol: "CRCLx", name: "Circle xStock", address: "0xfEbDEd1B0986a8ee107f5AB1a1c5a813491DeCEB", decimals: 18, priceUsd: 95, category: "stock", logo: "/logos/crcl.png", virtualUsd: 60000 },
  { symbol: "NFLX", xSymbol: "NFLXx", name: "Netflix xStock", address: "0xA6a65AC27E76cD53cB790473E4345c46e5eBf961", decimals: 18, priceUsd: 980, category: "stock", logo: "/logos/nflx.svg", virtualUsd: 65000 },
  { symbol: "AMD", xSymbol: "AMDx", name: "AMD xStock", address: "0x3522513E5F146a2006e2901b05f16B2821485E19", decimals: 18, priceUsd: 118, category: "stock", logo: "/logos/amd.svg", virtualUsd: 60000 },
  { symbol: "PYPL", xSymbol: "PYPLx", name: "PayPal xStock", address: "0xf706585e7e8900bE0267bEE3B9A2F70835EC6628", decimals: 18, priceUsd: 55, category: "stock", logo: "/logos/pyplx.png", virtualUsd: 60000 },
  { symbol: "MRNA", xSymbol: "MRNAx", name: "Moderna xStock", address: "0xeFD30445A4ec1f4b3E0a6f4d9bDbd215F805047F", decimals: 18, priceUsd: 220, category: "stock", logo: "/logos/mrnax.webp", virtualUsd: 60000 },
  { symbol: "OKLO", xSymbol: "OKLOx", name: "Oklo xStock", address: "0x4b0eE7C047D43cA403239f28f42115bEdB7c0076", decimals: 18, priceUsd: 18, category: "stock", logo: "/logos/oklox.png", virtualUsd: 60000 },
  { symbol: "XLE", xSymbol: "XLEx", name: "Energy SPDR xStock", address: "0x6F75AC3b1b6Fbe8Bb5F948e25aF03620f26Ae838", decimals: 18, priceUsd: 57, category: "stock", logo: "/logos/xlex.png", virtualUsd: 60000 },

  // Ink Blue-Chip Crypto & Stablecoins (>= $10M mcap)
  { symbol: "USDT0", xSymbol: "USDT0", name: "Tether USD0", address: "0x0200C29006150606B650577BBE7B6248F58470c1", decimals: 6, priceUsd: 1, category: "crypto", logo: "/logos/usdt0.svg", virtualUsd: 30000 },
  { symbol: "KBTC", xSymbol: "kBTC", name: "Kraken Wrapped BTC", address: "0x73E0C0d45E048D25Fc26Fa3159b0aA04BfA4Db98", decimals: 8, priceUsd: 45018, category: "crypto", logo: "/logos/kbtc.png", virtualUsd: 30000 },
  { symbol: "WEETH", xSymbol: "weETH", name: "Wrapped eETH", address: "0xA3D68b74bF0528fdD07263c60d6488749044914b", decimals: 18, priceUsd: 1554, category: "crypto", logo: "/logos/weeth.png", virtualUsd: 30000 },
  { symbol: "EZETH", xSymbol: "ezETH", name: "Renzo Restaked ETH", address: "0x2416092f143378750bb29b79eD961ab195CcEea5", decimals: 18, priceUsd: 1501, category: "crypto", logo: "/logos/ezeth.png", virtualUsd: 30000 },
  { symbol: "RSETH", xSymbol: "rsETH", name: "Kelp Restaked ETH", address: "0xc3eACf0612346366Db554C991D7858716db09f58", decimals: 18, priceUsd: 1516, category: "crypto", logo: "/logos/rseth.png", virtualUsd: 30000 },
  { symbol: "LINK", xSymbol: "LINK", name: "Chainlink", address: "0x71052BAe71C25C78E37fD12E5ff1101A71d9018F", decimals: 18, priceUsd: 7.33, category: "crypto", logo: "/logos/link.png", virtualUsd: 30000 },
  { symbol: "XAUT0", xSymbol: "XAUt0", name: "Tether Gold", address: "0xF50258D3c1dd88946C567920B986A12e65b50dAc", decimals: 6, priceUsd: 3659, category: "crypto", logo: "/logos/xaut0.png", virtualUsd: 30000 },
  { symbol: "RLUSD", xSymbol: "RLUSD", name: "Ripple USD", address: "0x8d58C0C60B8D6b88Fa98B291a646dB34d0F98258", decimals: 18, priceUsd: 1, category: "crypto", logo: "/logos/rlusd.png", virtualUsd: 30000 },
  { symbol: "USDG", xSymbol: "USDG", name: "Global Dollar", address: "0xe343167631d89B6Ffc58B88d6b7fB0228795491D", decimals: 6, priceUsd: 1, category: "crypto", logo: "/logos/usdg.png", virtualUsd: 30000 },
  { symbol: "PYUSD", xSymbol: "PYUSD", name: "PayPal USD", address: "0x142cdc44890978B506e745bB3Bd11607B7f7faEf", decimals: 6, priceUsd: 1, category: "crypto", logo: "/logos/pyusd.png", virtualUsd: 30000 },
  { symbol: "GHO", xSymbol: "GHO", name: "Aave GHO", address: "0xfc421aD3C883Bf9E7C4f42dE845C4e4405799e73", decimals: 18, priceUsd: 1, category: "crypto", logo: "/logos/gho.png", virtualUsd: 30000 },
  { symbol: "EURC", xSymbol: "EURC", name: "Circle Euro", address: "0x7956dB5b0e49d12CF9f1216BBb8f60e2D719A63f", decimals: 6, priceUsd: 1.07, category: "crypto", logo: "/logos/eurc.png", virtualUsd: 30000 },
  { symbol: "SOLVBTC", xSymbol: "SolvBTC", name: "Solv Protocol BTC", address: "0xaE4EFbc7736f963982aACb17EFA37fCBAb924cB3", decimals: 18, priceUsd: 44998, category: "crypto", logo: "/logos/solvbtc.png", virtualUsd: 30000 },
  { symbol: "WFRAX", xSymbol: "wFRAX", name: "Wrapped FRAX", address: "0x64445f0aecC51E94aD52d8AC56b7190e764E561a", decimals: 18, priceUsd: 0.29, category: "crypto", logo: "/logos/wfrax.png", virtualUsd: 30000 },
];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const [deployer] = await ethers.getSigners();
  const chainId = Number((await ethers.provider.getNetwork()).chainId);
  const factory = await ethers.getContractAt("DeepFactory", FACTORY_ADDR, deployer);
  const feeData = await ethers.provider.getFeeData();
  const baseFee = feeData.gasPrice ?? ethers.parseUnits("0.01", "gwei");
  const gasOverrides = {
    gasLimit: 300_000,
    maxFeePerGas: baseFee * 3n + ethers.parseUnits("0.005", "gwei"),
    maxPriorityFeePerGas: ethers.parseUnits("0.001", "gwei"),
  };

  const depFile = path.resolve(__dirname, "../../web/src/config/deployments.json");
  const existing = JSON.parse(fs.readFileSync(depFile, "utf8"));
  const chainKey = String(chainId);

  for (const a of NEW_PAIRS) {
    const code = await ethers.provider.getCode(a.address);
    if (!code || code === "0x") {
      console.warn(`Skipping ${a.xSymbol} (no code at ${a.address})`);
      continue;
    }
    const rawTokens = a.virtualUsd / a.priceUsd;
    const fixedStr = rawTokens >= 1 ? rawTokens.toFixed(Math.min(4, a.decimals)) : rawTokens.toFixed(Math.min(6, a.decimals));
    const virtualUnits = ethers.parseUnits(fixedStr, a.decimals);
    const tx = await factory.addAnchor(a.address, a.symbol, a.name, virtualUnits, gasOverrides);
    await tx.wait();
    console.log(`  Registered ${a.xSymbol} (${a.symbol}, dec=${a.decimals}) -> ${a.address}`);

    existing[chainKey].anchors[a.symbol] = {
      address: a.address,
      symbol: a.symbol,
      xSymbol: a.xSymbol,
      name: a.name,
      decimals: a.decimals,
      priceUsd: a.priceUsd,
      isNew: false,
      category: a.category,
      logo: a.logo,
    };
    await sleep(200);
  }

  fs.writeFileSync(depFile, JSON.stringify(existing, null, 2));
  console.log(`Total registered anchors in deployments.json: ${Object.keys(existing[chainKey].anchors).length}`);
  console.log(`Final balance: ${ethers.formatEther(await ethers.provider.getBalance(deployer.address))} ETH`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
