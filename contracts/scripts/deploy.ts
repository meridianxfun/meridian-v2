import { ethers, network } from "hardhat";
import * as fs from "fs";
import * as path from "path";

const ANCHOR_CONFIGS = [
  { symbol: "NVDA", name: "NVIDIA", priceUsd8: 135_00000000n, virtualRes: "500", faucet: "100", isNew: false },
  { symbol: "AAPL", name: "Apple", priceUsd8: 228_00000000n, virtualRes: "350", faucet: "100", isNew: false },
  { symbol: "TSLA", name: "Tesla", priceUsd8: 342_00000000n, virtualRes: "250", faucet: "100", isNew: false },
  { symbol: "MSFT", name: "Microsoft", priceUsd8: 418_00000000n, virtualRes: "200", faucet: "100", isNew: false },
  { symbol: "COIN", name: "Coinbase", priceUsd8: 264_00000000n, virtualRes: "300", faucet: "100", isNew: false },
  { symbol: "GOOGL", name: "Alphabet", priceUsd8: 176_00000000n, virtualRes: "400", faucet: "100", isNew: false },
  { symbol: "PLTR", name: "Palantir", priceUsd8: 74_00000000n, virtualRes: "800", faucet: "200", isNew: false },
  { symbol: "SPCX", name: "SpaceX", priceUsd8: 185_00000000n, virtualRes: "350", faucet: "100", isNew: false },
  { symbol: "MSTR", name: "Strategy", priceUsd8: 380_00000000n, virtualRes: "220", faucet: "100", isNew: false },
  { symbol: "HIMS", name: "Hims & Hers", priceUsd8: 32_00000000n, virtualRes: "1500", faucet: "500", isNew: false },
  { symbol: "AMC", name: "AMC Entertainment", priceUsd8: 5_00000000n, virtualRes: "5000", faucet: "1000", isNew: false },
  { symbol: "MNST", name: "Monster Beverage", priceUsd8: 54_00000000n, virtualRes: "1000", faucet: "200", isNew: true },
  { symbol: "CMG", name: "Chipotle", priceUsd8: 61_00000000n, virtualRes: "900", faucet: "200", isNew: true },
  { symbol: "SBUX", name: "Starbucks", priceUsd8: 98_00000000n, virtualRes: "600", faucet: "150", isNew: true },
  { symbol: "DPZ", name: "Domino's", priceUsd8: 445_00000000n, virtualRes: "180", faucet: "100", isNew: true },
  { symbol: "PEP", name: "PepsiCo", priceUsd8: 162_00000000n, virtualRes: "420", faucet: "100", isNew: true },
  { symbol: "KO", name: "Coca-Cola", priceUsd8: 64_00000000n, virtualRes: "900", faucet: "200", isNew: true },
  { symbol: "DASH", name: "DoorDash", priceUsd8: 172_00000000n, virtualRes: "400", faucet: "100", isNew: true },
];

const SEED_TOKENS = [
  {
    name: "Artificial Inu",
    symbol: "AI",
    anchor: "NVDA",
    description: "Community-driven AI token anchored directly to NVIDIA stock liquidity on Ink Chain.",
    socials: "https://x.com/deep_ink",
    initialBuy: "85",
  },
  {
    name: "Deep Kraken",
    symbol: "DEEP",
    anchor: "COIN",
    description: "Flagship meme coin paired with COIN on Ink Chain. Fees auto-cycle into burns and Deep 500.",
    socials: "https://x.com/deep_ink",
    initialBuy: "52",
  },
  {
    name: "Strategy Max",
    symbol: "STRATEGY",
    anchor: "MSTR",
    description: "Leveraged conviction culture token anchored to MSTR on Ink.",
    socials: "https://x.com/deep_ink",
    initialBuy: "34",
  },
  {
    name: "Orbital Asteroid",
    symbol: "ASTEROID",
    anchor: "SPCX",
    description: "Mars-bound community coin paired with SpaceX stock tokens.",
    socials: "https://x.com/deep_ink",
    initialBuy: "28",
  },
  {
    name: "Palantir Monitor",
    symbol: "MONITOR",
    anchor: "PLTR",
    description: "On-chain intelligence token anchored to PLTR.",
    socials: "https://x.com/deep_ink",
    initialBuy: "95",
  },
  {
    name: "iCoin",
    symbol: "ICOIN",
    anchor: "AAPL",
    description: "Cupertino-inspired coin anchored to Apple stock tokens on Ink.",
    socials: "https://x.com/deep_ink",
    initialBuy: "22",
  },
  {
    name: "Caffeine Rush",
    symbol: "LATTE",
    anchor: "SBUX",
    description: "First community launch paired with the new Starbucks stock market on Ink.",
    socials: "https://x.com/deep_ink",
    initialBuy: "40",
  },
  {
    name: "Green Bull",
    symbol: "ENERGY",
    anchor: "MNST",
    description: "Unleashed on Ink Chain paired with Monster Beverage.",
    socials: "https://x.com/deep_ink",
    initialBuy: "65",
  },
];

const SEED_VAULTS = [
  {
    name: "AI Nexus",
    symbol: "AINX",
    anchor: "NVDA",
    underlying: "AI",
    leverage: 2,
    capAnchor: "2000",
    navE18: "0.2431",
    refPriceUsd8: 135_00000000n,
    seedDeposit: "420",
  },
  {
    name: "NVDA 3x Long",
    symbol: "NVDAx3L",
    anchor: "NVDA",
    underlying: "NVDA",
    leverage: 3,
    capAnchor: "4200",
    navE18: "0.1313",
    refPriceUsd8: 135_00000000n,
    seedDeposit: "420",
  },
  {
    name: "TSLA 3x Long",
    symbol: "TSLAx3L",
    anchor: "TSLA",
    underlying: "TSLA",
    leverage: 3,
    capAnchor: "1800",
    navE18: "0.9043",
    refPriceUsd8: 342_00000000n,
    seedDeposit: "510",
  },
  {
    name: "AAPL 5x Long",
    symbol: "AAPLx5L",
    anchor: "AAPL",
    underlying: "AAPL",
    leverage: 5,
    capAnchor: "2500",
    navE18: "1.0863",
    refPriceUsd8: 228_00000000n,
    seedDeposit: "650",
  },
  {
    name: "MSTR 3x Long",
    symbol: "MSTRx3L",
    anchor: "MSTR",
    underlying: "MSTR",
    leverage: 3,
    capAnchor: "1500",
    navE18: "0.7420",
    refPriceUsd8: 380_00000000n,
    seedDeposit: "380",
  },
  {
    name: "COIN 3x Long",
    symbol: "COINx3L",
    anchor: "COIN",
    underlying: "COIN",
    leverage: 3,
    capAnchor: "2200",
    navE18: "0.5180",
    refPriceUsd8: 264_00000000n,
    seedDeposit: "490",
  },
];

async function main() {
  const [deployer] = await ethers.getSigners();
  const chainId = Number((await ethers.provider.getNetwork()).chainId);
  console.log(`Deploying DEEP Launchpad & DeepX Vaults on ${network.name} (chainId=${chainId})`);
  console.log(`Deployer: ${deployer.address}`);
  const bal = await ethers.provider.getBalance(deployer.address);
  console.log(`Balance: ${ethers.formatEther(bal)} ETH`);

  const treasury = deployer.address;

  const DeepFactory = await ethers.getContractFactory("DeepFactory");
  const factory = await DeepFactory.deploy(treasury, deployer.address);
  await factory.waitForDeployment();
  const factoryAddr = await factory.getAddress();
  console.log(`DeepFactory: ${factoryAddr}`);

  const DeepXVaultFactory = await ethers.getContractFactory("DeepXVaultFactory");
  const vaultFactory = await DeepXVaultFactory.deploy(treasury, deployer.address);
  await vaultFactory.waitForDeployment();
  const vaultFactoryAddr = await vaultFactory.getAddress();
  console.log(`DeepXVaultFactory: ${vaultFactoryAddr}`);

  const AnchorToken = await ethers.getContractFactory("AnchorToken");
  const anchorMap: Record<string, { address: string; symbol: string; name: string; priceUsd: number; isNew: boolean }> = {};

  for (const cfg of ANCHOR_CONFIGS) {
    const token = await AnchorToken.deploy(
      `${cfg.name} Stock Token`,
      cfg.symbol,
      cfg.priceUsd8,
      ethers.parseEther(cfg.faucet),
      true,
      deployer.address
    );
    await token.waitForDeployment();
    const addr = await token.getAddress();
    await (await factory.addAnchor(addr, cfg.symbol, cfg.name, ethers.parseEther(cfg.virtualRes))).wait();
    anchorMap[cfg.symbol] = {
      address: addr,
      symbol: cfg.symbol,
      name: cfg.name,
      priceUsd: Number(cfg.priceUsd8) / 1e8,
      isNew: cfg.isNew,
    };
    console.log(`  Anchor ${cfg.symbol}: ${addr}`);
  }

  // Seed initial tokens
  const launchedTokens: Array<{ symbol: string; token: string; pool: string; anchor: string }> = [];
  for (const seed of SEED_TOKENS) {
    const anchorInfo = anchorMap[seed.anchor];
    const anchorContract = await ethers.getContractAt("AnchorToken", anchorInfo.address);
    const buyAmt = ethers.parseEther(seed.initialBuy);
    await (await anchorContract.mint(deployer.address, buyAmt)).wait();
    await (await anchorContract.approve(factoryAddr, buyAmt)).wait();

    const tx = await factory.launchToken(
      seed.name,
      seed.symbol,
      "",
      seed.description,
      seed.socials,
      anchorInfo.address,
      buyAmt
    );
    await tx.wait();
    const all = await factory.getAllTokens();
    const last = all[all.length - 1];
    launchedTokens.push({
      symbol: seed.symbol,
      token: last.token,
      pool: last.pool,
      anchor: seed.anchor,
    });
    console.log(`  Token $${seed.symbol} (${seed.anchor}): ${last.token} / pool ${last.pool}`);
  }

  // Seed DeepX leveraged vaults
  const deployedVaults: Array<{ symbol: string; vault: string; anchor: string; leverage: number }> = [];
  for (const v of SEED_VAULTS) {
    const anchorInfo = anchorMap[v.anchor];
    await (
      await vaultFactory.createVault(
        v.name,
        v.symbol,
        anchorInfo.address,
        v.underlying,
        v.leverage,
        ethers.parseEther(v.capAnchor),
        ethers.parseEther(v.navE18),
        v.refPriceUsd8
      )
    ).wait();

    const allV = await vaultFactory.getAllVaults();
    const lastV = allV[allV.length - 1];
    const anchorContract = await ethers.getContractAt("AnchorToken", anchorInfo.address);
    const vaultContract = await ethers.getContractAt("DeepXVault", lastV.vault);
    const depAmt = ethers.parseEther(v.seedDeposit);
    await (await anchorContract.mint(deployer.address, depAmt)).wait();
    await (await anchorContract.approve(lastV.vault, depAmt)).wait();
    await (await vaultContract.mint(depAmt)).wait();

    deployedVaults.push({
      symbol: v.symbol,
      vault: lastV.vault,
      anchor: v.anchor,
      leverage: v.leverage,
    });
    console.log(`  Vault $${v.symbol} (${v.leverage}x): ${lastV.vault}`);
  }

  const outDir = path.resolve(__dirname, "../../web/src/config");
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, "deployments.json");

  let existing: Record<string, unknown> = {};
  if (fs.existsSync(outPath)) {
    try {
      existing = JSON.parse(fs.readFileSync(outPath, "utf8"));
    } catch {}
  }

  existing[String(chainId)] = {
    network: network.name,
    chainId,
    treasury,
    deepFactory: factoryAddr,
    deepXVaultFactory: vaultFactoryAddr,
    anchors: anchorMap,
    seededTokens: launchedTokens,
    seededVaults: deployedVaults,
    deployedAt: new Date().toISOString(),
  };

  fs.writeFileSync(outPath, JSON.stringify(existing, null, 2));
  console.log(`\nSaved deployment manifest to ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
