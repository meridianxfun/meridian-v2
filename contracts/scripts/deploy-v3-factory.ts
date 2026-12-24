import { ethers } from "hardhat";
import fs from "fs";
import path from "path";

const INK_NPM = "0xC0836E5B058BBE22ae2266e1AC488A1A0fD8DCE8";
const INK_ROUTER = "0x177778F19E89dD1012BdBe603F144088A95C4B53";
const INK_QUOTER = "0x96b572D2d880cf2Fa2563651BD23ADE6f5516652";
const TARGET_OPENING_MCAP_USD = 4000;

async function main() {
  const [deployer] = await ethers.getSigners();
  console.log("Deploying MeridianV3Factory with:", deployer.address);
  const balBefore = await ethers.provider.getBalance(deployer.address);
  console.log("Balance before:", ethers.formatEther(balBefore), "ETH");

  const Factory = await ethers.getContractFactory("MeridianV3Factory");
  const factory = await Factory.deploy(INK_NPM, INK_ROUTER, deployer.address);
  await factory.waitForDeployment();
  const factoryAddr = await factory.getAddress();
  console.log("MeridianV3Factory deployed at:", factoryAddr);

  const depPath = path.join(__dirname, "../../web/src/config/deployments.json");
  const deployments = JSON.parse(fs.readFileSync(depPath, "utf8"));
  const ink = deployments["57073"];
  const entries = Object.entries(ink.anchors) as Array<[string, any]>;

  console.log(`Registering ${entries.length} official Ink anchors at $${TARGET_OPENING_MCAP_USD} opening MCAP...`);
  let done = 0;
  for (const [key, a] of entries) {
    const decimals: number = a.decimals ?? 18;
    const priceUsd: number = a.priceUsd && a.priceUsd > 0 ? a.priceUsd : 1;
    const tokensNeeded = TARGET_OPENING_MCAP_USD / priceUsd;
    const formatted = tokensNeeded.toFixed(Math.min(decimals, 6));
    const virtualReserve = ethers.parseUnits(formatted, decimals);

    const tx = await factory.addAnchor(a.address, a.symbol || key, a.name || key, virtualReserve);
    await tx.wait();
    done++;
    if (done % 10 === 0 || done === entries.length) {
      console.log(`  Registered ${done}/${entries.length} (${key}: ${formatted})`);
    }
  }

  // Save new V3 factory & Uniswap V3 addresses into deployments.json
  ink.deepFactory = factoryAddr;
  ink.factoryVersion = "v3";
  ink.uniswapV3 = {
    factory: "0x640887A9ba3A9C53Ed27D0F7e8246A4F933f3424",
    positionManager: INK_NPM,
    swapRouter: INK_ROUTER,
    quoterV2: INK_QUOTER,
    poolFee: 10000,
  };
  fs.writeFileSync(depPath, JSON.stringify(deployments, null, 2) + "\n");

  const balAfter = await ethers.provider.getBalance(deployer.address);
  console.log("Done! Balance after:", ethers.formatEther(balAfter), "ETH");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
