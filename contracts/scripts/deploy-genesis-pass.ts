import { ethers } from "hardhat";

async function main() {
  const [deployer] = await ethers.getSigners();
  const network = await ethers.provider.getNetwork();
  console.log("Deploying MeridianGenesisPass on chainId:", network.chainId.toString());
  console.log("Deployer:", deployer.address);

  const MRDN = "0xe7d95AF2A587407fCEfc732c8755c3A693bf37E6";
  const TREASURY = deployer.address;

  const Factory = await ethers.getContractFactory("MeridianGenesisPass");
  const pass = await Factory.deploy(MRDN, TREASURY);
  await pass.waitForDeployment();
  const addr = await pass.getAddress();

  console.log("MeridianGenesisPass deployed to:", addr);
  console.log("MAX_SUPPLY:", (await pass.MAX_SUPPLY()).toString());
  console.log("ethMintPrice:", ethers.formatEther(await pass.ethMintPrice()), "ETH");
  console.log("mrdnBurnPrice:", ethers.formatEther(await pass.mrdnBurnPrice()), "MRDN");
  console.log("mintActive:", await pass.mintActive());
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
