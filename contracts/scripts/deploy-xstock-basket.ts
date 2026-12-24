import { ethers } from "hardhat";

const INK_SWAP_ROUTER_02 = "0x177778F19E89dD1012BdBe603F144088A95C4B53";

async function main() {
  const [deployer] = await ethers.getSigners();
  const network = await ethers.provider.getNetwork();
  console.log("Deploying MeridianXStockBasket on chainId:", network.chainId.toString());
  console.log("Deployer:", deployer.address);

  const Factory = await ethers.getContractFactory("MeridianXStockBasket");
  const basket = await Factory.deploy(INK_SWAP_ROUTER_02);
  await basket.waitForDeployment();
  const addr = await basket.getAddress();
  console.log("MeridianXStockBasket deployed:", addr);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
