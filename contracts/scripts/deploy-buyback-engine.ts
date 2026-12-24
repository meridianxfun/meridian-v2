import { ethers } from "hardhat";

const WETH_INK = "0x4200000000000000000000000000000000000006";
const MRDN_INK = "0xe7d95AF2A587407fCEfc732c8755c3A693bf37E6";
const SWAP_ROUTER_INK = "0x177778F19E89dD1012BdBe603F144088A95C4B53";
const STAKING_INK = "0xc2842f9e1a65c846cdb362d55fdb2e65a100577a";

async function main() {
  const [deployer] = await ethers.getSigners();
  const net = await ethers.provider.getNetwork();
  console.log("Deploying MeridianBuybackEngine on chainId:", net.chainId.toString());
  console.log("Deployer:", deployer.address);

  const Factory = await ethers.getContractFactory("MeridianBuybackEngine");
  const engine = await Factory.deploy(
    WETH_INK,
    MRDN_INK,
    SWAP_ROUTER_INK,
    STAKING_INK,
    deployer.address
  );
  await engine.waitForDeployment();
  const addr = await engine.getAddress();
  console.log("MeridianBuybackEngine deployed:", addr);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
