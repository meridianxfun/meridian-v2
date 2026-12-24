import { ethers, network } from "hardhat";
import * as fs from "fs";
import * as path from "path";

const FACTORY_ADDR = "0x72358Cf32115e7a2897472AEcAe4DA6e3cdE2fdd";

const CRYPTO_ANCHORS = [
  {
    symbol: "USDC",
    xSymbol: "USDC",
    name: "USD Coin",
    address: "0x2D270e6886d130D724215A266106e6832161EAEd",
    decimals: 6,
    priceUsd: 1,
    virtualUnits: ethers.parseUnits("30000", 6), // $30,000 opening cap
  },
  {
    symbol: "ETH",
    xSymbol: "WETH",
    name: "Wrapped Ether",
    address: "0x4200000000000000000000000000000000000006",
    decimals: 18,
    priceUsd: 2500,
    virtualUnits: ethers.parseUnits("12", 18), // 12 WETH (~$30,000 opening cap)
  },
];

async function main() {
  const [deployer] = await ethers.getSigners();
  const chainId = Number((await ethers.provider.getNetwork()).chainId);
  console.log(`Registering USDC & ETH (WETH) anchors on ${network.name} (${chainId}) factory ${FACTORY_ADDR}`);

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

  for (const a of CRYPTO_ANCHORS) {
    const code = await ethers.provider.getCode(a.address);
    if (!code || code === "0x") throw new Error(`No bytecode at ${a.address}`);
    const tx = await factory.addAnchor(a.address, a.symbol, a.name, a.virtualUnits, gasOverrides);
    await tx.wait();
    console.log(`  Registered ${a.symbol} (${a.xSymbol}) -> ${a.address}`);

    existing[chainKey].anchors[a.symbol] = {
      address: a.address,
      symbol: a.symbol,
      xSymbol: a.xSymbol,
      name: a.name,
      decimals: a.decimals,
      priceUsd: a.priceUsd,
      isNew: false,
      category: "crypto",
    };
  }

  fs.writeFileSync(depFile, JSON.stringify(existing, null, 2));
  console.log("Updated deployments.json with USDC & ETH.");
  console.log(`Final balance: ${ethers.formatEther(await ethers.provider.getBalance(deployer.address))} ETH`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
