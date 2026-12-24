import { ethers } from "hardhat";
import * as fs from "fs";
import * as path from "path";

const FACTORY_ADDR = "0x4273831b67B93716F27a0349936372845BaaA21a";
const VAULT_FACTORY_ADDR = "0x41E6AD0F452404caecA81d09DeE1746837eE72DE";

const ANCHOR_MAP: Record<string, { address: string; symbol: string; name: string; priceUsd: number; isNew: boolean }> = {
  NVDA: { address: "0x9a4c7e95B280048dED51C8da6101AB1E14F7132C", symbol: "NVDA", name: "NVIDIA", priceUsd: 135, isNew: false },
  AAPL: { address: "0x020a086de6e9CF3ADE76fadD38c60eEAa1D3dbd3", symbol: "AAPL", name: "Apple", priceUsd: 228, isNew: false },
  TSLA: { address: "0xd9198Ee3046C68dfED8bc9b4B220eF820655bb7C", symbol: "TSLA", name: "Tesla", priceUsd: 342, isNew: false },
  MSFT: { address: "0xcB77fffC8Af928d20B9677AB511F7B2dB580b4E1", symbol: "MSFT", name: "Microsoft", priceUsd: 418, isNew: false },
  COIN: { address: "0x6191e8C1e6797Ccf77EB9C4EDba448B177dDCD3B", symbol: "COIN", name: "Coinbase", priceUsd: 264, isNew: false },
  GOOGL: { address: "0xA99feECAd708a9F6Ab9Ac2600d7da51d2811A185", symbol: "GOOGL", name: "Alphabet", priceUsd: 176, isNew: false },
  PLTR: { address: "0x54a1b8bd3AC7cd425eC3D33b5caDf7A519238165", symbol: "PLTR", name: "Palantir", priceUsd: 74, isNew: false },
  SPCX: { address: "0x6f12fAe786Ca4e10675962C84269812f08F4b71B", symbol: "SPCX", name: "SpaceX", priceUsd: 185, isNew: false },
  MSTR: { address: "0xA8016ce79911fa3D035d563413eF2975B8f4344f", symbol: "MSTR", name: "Strategy", priceUsd: 380, isNew: false },
  HIMS: { address: "0xDAdB83C67Eb0c5b90c1dF51023Dd05500408196B", symbol: "HIMS", name: "Hims & Hers", priceUsd: 32, isNew: false },
  AMC: { address: "0x50309f8600fEf0a47d5ba7789920ff1A256E44Ba", symbol: "AMC", name: "AMC Entertainment", priceUsd: 5, isNew: false },
  MNST: { address: "0x46A00aF98b569b483CE74B054557176f28E38771", symbol: "MNST", name: "Monster Beverage", priceUsd: 54, isNew: true },
  CMG: { address: "0x4B1E57e61C7cBbbD2edcf41674D6C9056ca93E6F", symbol: "CMG", name: "Chipotle", priceUsd: 61, isNew: true },
  SBUX: { address: "0x1F8E5EF5FC065D13C071bE7155f6A02368F09085", symbol: "SBUX", name: "Starbucks", priceUsd: 98, isNew: true },
  DPZ: { address: "0x9898E262230b2a5C4bB88c8aAE3C7dC643524508", symbol: "DPZ", name: "Domino's", priceUsd: 445, isNew: true },
  PEP: { address: "0x93366E264BA8134cE2266b18e9F480Bd17c569F2", symbol: "PEP", name: "PepsiCo", priceUsd: 162, isNew: true },
  KO: { address: "0x80ba4629C81641d288025a2191028BE05A55E5a5", symbol: "KO", name: "Coca-Cola", priceUsd: 64, isNew: true },
  DASH: { address: "0x8855748429A0bECba150a4B7d316bc1880E6156D", symbol: "DASH", name: "DoorDash", priceUsd: 172, isNew: true },
};

const SEED_TOKENS = [
  { name: "Artificial Inu", symbol: "AI", anchor: "NVDA", description: "Community-driven AI token anchored directly to NVIDIA stock liquidity on Ink Chain.", socials: "https://x.com/deep_ink", initialBuy: "85" },
  { name: "Deep Kraken", symbol: "DEEP", anchor: "COIN", description: "Flagship meme coin paired with COIN on Ink Chain. Fees auto-cycle into burns and Deep 500.", socials: "https://x.com/deep_ink", initialBuy: "52" },
  { name: "Strategy Max", symbol: "STRATEGY", anchor: "MSTR", description: "Leveraged conviction culture token anchored to MSTR on Ink.", socials: "https://x.com/deep_ink", initialBuy: "34" },
  { name: "Orbital Asteroid", symbol: "ASTEROID", anchor: "SPCX", description: "Mars-bound community coin paired with SpaceX stock tokens.", socials: "https://x.com/deep_ink", initialBuy: "28" },
  { name: "Palantir Monitor", symbol: "MONITOR", anchor: "PLTR", description: "On-chain intelligence token anchored to PLTR.", socials: "https://x.com/deep_ink", initialBuy: "95" },
  { name: "iCoin", symbol: "ICOIN", anchor: "AAPL", description: "Cupertino-inspired coin anchored to Apple stock tokens on Ink.", socials: "https://x.com/deep_ink", initialBuy: "22" },
  { name: "Caffeine Rush", symbol: "LATTE", anchor: "SBUX", description: "First community launch paired with the new Starbucks stock market on Ink.", socials: "https://x.com/deep_ink", initialBuy: "40" },
  { name: "Green Bull", symbol: "ENERGY", anchor: "MNST", description: "Unleashed on Ink Chain paired with Monster Beverage.", socials: "https://x.com/deep_ink", initialBuy: "65" },
];

const SEED_VAULTS = [
  { name: "AI Nexus", symbol: "AINX", anchor: "NVDA", underlying: "AI", leverage: 2, capAnchor: "2000", navE18: "0.2431", refPriceUsd8: 135_00000000n, seedDeposit: "420" },
  { name: "NVDA 3x Long", symbol: "NVDAx3L", anchor: "NVDA", underlying: "NVDA", leverage: 3, capAnchor: "4200", navE18: "0.1313", refPriceUsd8: 135_00000000n, seedDeposit: "420" },
  { name: "TSLA 3x Long", symbol: "TSLAx3L", anchor: "TSLA", underlying: "TSLA", leverage: 3, capAnchor: "1800", navE18: "0.9043", refPriceUsd8: 342_00000000n, seedDeposit: "510" },
  { name: "AAPL 5x Long", symbol: "AAPLx5L", anchor: "AAPL", underlying: "AAPL", leverage: 5, capAnchor: "2500", navE18: "1.0863", refPriceUsd8: 228_00000000n, seedDeposit: "650" },
  { name: "MSTR 3x Long", symbol: "MSTRx3L", anchor: "MSTR", underlying: "MSTR", leverage: 3, capAnchor: "1500", navE18: "0.7420", refPriceUsd8: 380_00000000n, seedDeposit: "380" },
  { name: "COIN 3x Long", symbol: "COINx3L", anchor: "COIN", underlying: "COIN", leverage: 3, capAnchor: "2200", navE18: "0.5180", refPriceUsd8: 264_00000000n, seedDeposit: "490" },
];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const [deployer] = await ethers.getSigners();
  const factory = await ethers.getContractAt("DeepFactory", FACTORY_ADDR);
  const vaultFactory = await ethers.getContractAt("DeepXVaultFactory", VAULT_FACTORY_ADDR);

  console.log("Seeding Ink Mainnet tokens & DeepX vaults...");
  const existingTokens = await factory.getAllTokens();
  const existingSymbols = new Set(existingTokens.map((t: any) => t.symbol));

  for (const seed of SEED_TOKENS) {
    if (existingSymbols.has(seed.symbol)) {
      console.log(`  Skip $${seed.symbol} (already launched)`);
      continue;
    }
    const anchorInfo = ANCHOR_MAP[seed.anchor];
    const anchorContract = await ethers.getContractAt("AnchorToken", anchorInfo.address);
    const buyAmt = ethers.parseEther(seed.initialBuy);

    const bal = await anchorContract.balanceOf(deployer.address);
    if (bal < buyAmt) {
      await (await anchorContract.mint(deployer.address, buyAmt)).wait(2);
      await sleep(1500);
    }
    const allow = await anchorContract.allowance(deployer.address, FACTORY_ADDR);
    if (allow < buyAmt) {
      await (await anchorContract.approve(FACTORY_ADDR, buyAmt)).wait(2);
      await sleep(1500);
    }

    const tx = await factory.launchToken(
      seed.name,
      seed.symbol,
      "",
      seed.description,
      seed.socials,
      anchorInfo.address,
      buyAmt,
      { gasLimit: 4_500_000 }
    );
    await tx.wait(2);
    await sleep(1500);
    console.log(`  Launched $${seed.symbol} (${seed.anchor})`);
  }

  const allTokens = await factory.getAllTokens();
  const launchedTokens = allTokens.map((t: any) => ({
    symbol: t.symbol,
    token: t.token,
    pool: t.pool,
    anchor: Object.values(ANCHOR_MAP).find((a) => a.address.toLowerCase() === t.anchorToken.toLowerCase())?.symbol || "NVDA",
  }));

  const existingVaults = await vaultFactory.getAllVaults();
  const existingVaultSyms = new Set(existingVaults.map((v: any) => v.symbol));

  for (const v of SEED_VAULTS) {
    if (existingVaultSyms.has(v.symbol)) {
      console.log(`  Skip vault $${v.symbol} (already created)`);
      continue;
    }
    const anchorInfo = ANCHOR_MAP[v.anchor];
    await (
      await vaultFactory.createVault(
        v.name,
        v.symbol,
        anchorInfo.address,
        v.underlying,
        v.leverage,
        ethers.parseEther(v.capAnchor),
        ethers.parseEther(v.navE18),
        v.refPriceUsd8,
        { gasLimit: 3_500_000 }
      )
    ).wait(2);
    await sleep(1500);

    const allV = await vaultFactory.getAllVaults();
    const lastV = allV[allV.length - 1];
    const anchorContract = await ethers.getContractAt("AnchorToken", anchorInfo.address);
    const vaultContract = await ethers.getContractAt("DeepXVault", lastV.vault);
    const depAmt = ethers.parseEther(v.seedDeposit);

    await (await anchorContract.mint(deployer.address, depAmt)).wait(2);
    await sleep(1500);
    await (await anchorContract.approve(lastV.vault, depAmt)).wait(2);
    await sleep(1500);
    await (await vaultContract.mint(depAmt, { gasLimit: 500_000 })).wait(2);
    await sleep(1500);
    console.log(`  Created & seeded vault $${v.symbol} (${v.leverage}x): ${lastV.vault}`);
  }

  const allVaults = await vaultFactory.getAllVaults();
  const deployedVaults = allVaults.map((v: any) => ({
    symbol: v.symbol,
    vault: v.vault,
    anchor: Object.values(ANCHOR_MAP).find((a) => a.address.toLowerCase() === v.anchorToken.toLowerCase())?.symbol || "NVDA",
    leverage: Number(v.leverage),
  }));

  const outPath = path.resolve(__dirname, "../../web/src/config/deployments.json");
  let existing: Record<string, unknown> = {};
  if (fs.existsSync(outPath)) {
    try { existing = JSON.parse(fs.readFileSync(outPath, "utf8")); } catch {}
  }

  existing["57073"] = {
    network: "inkMainnet",
    chainId: 57073,
    treasury: deployer.address,
    deepFactory: FACTORY_ADDR,
    deepXVaultFactory: VAULT_FACTORY_ADDR,
    anchors: ANCHOR_MAP,
    seededTokens: launchedTokens,
    seededVaults: deployedVaults,
    deployedAt: new Date().toISOString(),
  };

  fs.writeFileSync(outPath, JSON.stringify(existing, null, 2));
  const remBal = await ethers.provider.getBalance(deployer.address);
  console.log(`\nDone! Remaining Ink Mainnet ETH: ${ethers.formatEther(remBal)}`);
  console.log(`Saved manifest to ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
