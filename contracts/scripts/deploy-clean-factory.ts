import { ethers, network } from "hardhat";
import * as fs from "fs";
import * as path from "path";

const OFFICIAL_INK_XSTOCKS = [
  { symbol: "NVDA", xSymbol: "NVDAx", name: "NVIDIA xStock", address: "0xc845b2894dBddd03858fd2D643B4eF725fE0849d", priceUsd: 135, virtualUsd: 65000, isNew: false },
  { symbol: "AAPL", xSymbol: "AAPLx", name: "Apple xStock", address: "0x9d275685dC284C8eB1C79f6ABA7a63Dc75ec890a", priceUsd: 228, virtualUsd: 65000, isNew: false },
  { symbol: "TSLA", xSymbol: "TSLAx", name: "Tesla xStock", address: "0x8aD3c73F833d3F9A523aB01476625F269aEB7Cf0", priceUsd: 342, virtualUsd: 65000, isNew: false },
  { symbol: "MSFT", xSymbol: "MSFTx", name: "Microsoft xStock", address: "0x5621737f42dAE558b81269FcB9E9E70c19Aa6b35", priceUsd: 418, virtualUsd: 65000, isNew: false },
  { symbol: "COIN", xSymbol: "COINx", name: "Coinbase xStock", address: "0x364f210f430eC2448Fc68A49203040F6124096F0", priceUsd: 264, virtualUsd: 65000, isNew: false },
  { symbol: "GOOGL", xSymbol: "GOOGLx", name: "Alphabet xStock", address: "0xe92f673Ca36C5E2Efd2DE7628f815f84807e803F", priceUsd: 176, virtualUsd: 65000, isNew: false },
  { symbol: "PLTR", xSymbol: "PLTRx", name: "Palantir xStock", address: "0x6d482CeC5f9dd1f05CCee9Fd3ff79B246170F8e2", priceUsd: 74, virtualUsd: 65000, isNew: false },
  { symbol: "SPCX", xSymbol: "SPCXx", name: "SpaceX xStock", address: "0x68fa48B1C2FE52b3D776E1953e0E782b5044Ce28", priceUsd: 185, virtualUsd: 65000, isNew: false },
  { symbol: "MSTR", xSymbol: "MSTRx", name: "MicroStrategy xStock", address: "0xAE2f842EF90C0d5213259Ab82639D5BBF649b08E", priceUsd: 380, virtualUsd: 65000, isNew: false },
  { symbol: "HIMS", xSymbol: "HIMSx", name: "Hims & Hers xStock", address: "0x55600dfB3943a2db1A49b250e1E9114E4AD2174f", priceUsd: 32, virtualUsd: 60000, isNew: false },
  { symbol: "AMC", xSymbol: "AMCx", name: "AMC Entertainment xStock", address: "0xec3288372Ddec8C1E4D8Dd42753D8B3882343d85", priceUsd: 5, virtualUsd: 60000, isNew: false },
  { symbol: "MNST", xSymbol: "MNSTx", name: "Monster xStock", address: "0x8499b26BBfC8c3830a37b92E47DF2d7cBc0154e9", priceUsd: 54, virtualUsd: 60000, isNew: true },
  { symbol: "CMG", xSymbol: "CMGx", name: "Chipotle xStock", address: "0xDad1865dD327fD305DF6ec6aCCEDE2B5fAAEC9cA", priceUsd: 61, virtualUsd: 60000, isNew: true },
  { symbol: "SBUX", xSymbol: "SBUXx", name: "Starbucks xStock", address: "0x5667C2D45ACb2933CE129B53615aAF17C69f262c", priceUsd: 98, virtualUsd: 60000, isNew: true },
  { symbol: "DPZ", xSymbol: "DPZx", name: "Domino's Pizza xStock", address: "0x14E7901b89158E80a953cfeF3CeBE065f9CB8eef", priceUsd: 445, virtualUsd: 60000, isNew: true },
  { symbol: "PEP", xSymbol: "PEPx", name: "PepsiCo xStock", address: "0x36c424a6EC0e264b1616102Ad63eD2aD7857413e", priceUsd: 162, virtualUsd: 60000, isNew: true },
  { symbol: "KO", xSymbol: "KOx", name: "Coca-Cola xStock", address: "0xdCC1a2699441079dA889B1F49e12B69cC791129b", priceUsd: 64, virtualUsd: 60000, isNew: true },
  { symbol: "DASH", xSymbol: "DASHx", name: "DoorDash xStock", address: "0xF38665a4a42A1E7eEB36A5f26D1757B788E64A4F", priceUsd: 172, virtualUsd: 60000, isNew: true },
];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const [deployer] = await ethers.getSigners();
  const chainId = Number((await ethers.provider.getNetwork()).chainId);
  console.log(`Deploying clean DeepFactory (0 demo tokens) on ${network.name} (${chainId}) as ${deployer.address}`);
  console.log(`Initial balance: ${ethers.formatEther(await ethers.provider.getBalance(deployer.address))} ETH`);

  const feeData = await ethers.provider.getFeeData();
  const baseFee = feeData.gasPrice ?? ethers.parseUnits("0.01", "gwei");
  const gasOverrides = {
    maxFeePerGas: baseFee * 3n + ethers.parseUnits("0.005", "gwei"),
    maxPriorityFeePerGas: ethers.parseUnits("0.001", "gwei"),
  };

  const DeepFactory = await ethers.getContractFactory("DeepFactory");
  const factory = await DeepFactory.deploy(deployer.address, deployer.address, gasOverrides);
  await factory.waitForDeployment();
  const factoryAddr = await factory.getAddress();
  console.log(`Clean OnyxFactory: ${factoryAddr}`);

  const anchorsMap: Record<string, { address: string; symbol: string; xSymbol: string; name: string; priceUsd: number; isNew: boolean }> = {};

  for (const s of OFFICIAL_INK_XSTOCKS) {
    const virtualTokens = Math.max(10, Math.round(s.virtualUsd / s.priceUsd));
    const tx = await factory.addAnchor(
      s.address,
      s.symbol,
      s.name,
      ethers.parseUnits(String(virtualTokens), 18),
      { gasLimit: 300_000, ...gasOverrides }
    );
    await tx.wait();
    anchorsMap[s.symbol] = {
      address: s.address,
      symbol: s.symbol,
      xSymbol: s.xSymbol,
      name: s.name,
      priceUsd: s.priceUsd,
      isNew: s.isNew,
    };
    console.log(`  Anchor registered: ${s.xSymbol} (${s.symbol})`);
    await sleep(250);
  }

  const depFile = path.resolve(__dirname, "../../web/src/config/deployments.json");
  const existing = JSON.parse(fs.readFileSync(depFile, "utf8"));
  const chainKey = String(chainId);
  existing[chainKey] = {
    ...existing[chainKey],
    chainId,
    network: network.name,
    deployedAt: new Date().toISOString(),
    treasury: deployer.address,
    deepFactory: factoryAddr,
    anchors: anchorsMap,
    seededTokens: [],
  };
  fs.writeFileSync(depFile, JSON.stringify(existing, null, 2));

  console.log(`Updated deployments.json with clean factory ${factoryAddr} and 0 seeded tokens.`);
  console.log(`Final balance: ${ethers.formatEther(await ethers.provider.getBalance(deployer.address))} ETH`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
