import { ethers } from "hardhat";
import fs from "fs";
import path from "path";

const TARGET_OPENING_MCAP_USD = 4000; // $4,000 Montra-style opening market cap

async function main() {
  const [deployer] = await ethers.getSigners();
  const depPath = path.join(__dirname, "../../web/src/config/deployments.json");
  const deployments = JSON.parse(fs.readFileSync(depPath, "utf8"));
  const ink = deployments["57073"];
  if (!ink?.deepFactory) throw new Error("Missing Ink Mainnet deepFactory");

  const factory = await ethers.getContractAt("DeepFactory", ink.deepFactory, deployer);
  const entries = Object.entries(ink.anchors) as Array<[string, any]>;

  console.log(`Updating ${entries.length} anchors on DeepFactory ${ink.deepFactory} to $${TARGET_OPENING_MCAP_USD} opening MCAP...`);
  let updated = 0;

  for (const [key, a] of entries) {
    const decimals: number = a.decimals ?? 18;
    const priceUsd: number = a.priceUsd && a.priceUsd > 0 ? a.priceUsd : 1;
    const tokensNeeded = TARGET_OPENING_MCAP_USD / priceUsd;
    const formatted = tokensNeeded.toFixed(Math.min(decimals, 6));
    const virtualReserve = ethers.parseUnits(formatted, decimals);

    const tx = await factory.addAnchor(a.address, a.symbol || key, a.name || key, virtualReserve);
    await tx.wait();
    updated++;
    if (updated % 10 === 0 || updated === entries.length) {
      console.log(`  Updated ${updated}/${entries.length} (${key}: ${formatted} ${a.xSymbol || key})`);
    }
  }

  const bal = await ethers.provider.getBalance(deployer.address);
  console.log("Done! Deployer balance:", ethers.formatEther(bal), "ETH");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
