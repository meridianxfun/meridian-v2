import { ethers } from "hardhat";
import { mineV4HookSalt, MERIDIAN_V4_HOOK_FLAGS } from "./mine-v4-hook-salt";

/**
 * Official Uniswap V4 PoolManager on Ink Mainnet (Chain ID 57073).
 */
const INK_MAINNET_V4_POOL_MANAGER = "0x360e68faccca8ca495c1b759fd9eee466db9fb32";
const MERIDIAN_TREASURY = "0xDbd24cDeDc947B820b23ac47BD7B66A81C2Bf171";
const BURN_SINK = "0x000000000000000000000000000000000000dEaD";

async function main() {
  const network = await ethers.provider.getNetwork();
  const [deployer] = await ethers.getSigners();

  console.log("=== MERIDIAN V4 & Stealth Suite Deployment Plan ===");
  console.log("Network:", network.name, `(chainId=${network.chainId})`);
  console.log("Deployer:", deployer.address);
  console.log("Target Ink V4 PoolManager:", INK_MAINNET_V4_POOL_MANAGER);

  if (network.chainId === 57073n && process.env.CONFIRM_MAINNET_V4_DEPLOY !== "true") {
    console.log(
      "\n[DRY-RUN GUARD] Set CONFIRM_MAINNET_V4_DEPLOY=true after pre-mainnet audit to broadcast on Ink Mainnet."
    );
    return;
  }

  // 1. Deploy deterministic CREATE2 deployer
  const Create2Factory = await ethers.getContractFactory("MeridianCreate2Deployer");
  const create2Deployer = await Create2Factory.deploy();
  await create2Deployer.waitForDeployment();
  const create2Addr = await create2Deployer.getAddress();
  console.log("1. MeridianCreate2Deployer:", create2Addr);

  // 2. Mine CREATE2 salt for MeridianV4Hook (exact V4 lower-14-bit flags: BEFORE_SWAP | AFTER_SWAP = 0x00C0)
  const HookFactory = await ethers.getContractFactory("MeridianV4Hook");
  const hookInitCode = ethers.concat([
    HookFactory.bytecode,
    HookFactory.interface.encodeDeploy([
      INK_MAINNET_V4_POOL_MANAGER,
      MERIDIAN_TREASURY,
      BURN_SINK,
      deployer.address,
      deployer.address,
    ]),
  ]);
  const initCodeHash = ethers.keccak256(hookInitCode);
  const mined = mineV4HookSalt(create2Addr, initCodeHash, MERIDIAN_V4_HOOK_FLAGS);
  console.log(
    `2. Mined V4 Hook salt in ${mined.iterations} iterations -> ${mined.hookAddress} (salt=${mined.salt})`
  );

  // 3. Deploy MeridianV4Hook at mined permissioned address
  const deployTx = await create2Deployer.deploy(mined.salt, hookInitCode);
  await deployTx.wait();
  const hook = HookFactory.attach(mined.hookAddress);
  console.log("3. MeridianV4Hook deployed:", mined.hookAddress);

  // 4. Deploy MeridianV4Factory & wire to hook
  const V4Factory = await ethers.getContractFactory("MeridianV4Factory");
  const v4Factory = await V4Factory.deploy(INK_MAINNET_V4_POOL_MANAGER, mined.hookAddress);
  await v4Factory.waitForDeployment();
  const v4FactoryAddr = await v4Factory.getAddress();
  await (await hook.setFactory(v4FactoryAddr)).wait();
  console.log("4. MeridianV4Factory deployed & wired:", v4FactoryAddr);

  // 5. Deploy MeridianStealthRegistry (EIP-5564 / EIP-6538)
  const StealthFactory = await ethers.getContractFactory("MeridianStealthRegistry");
  const stealth = await StealthFactory.deploy();
  await stealth.waitForDeployment();
  console.log("5. MeridianStealthRegistry deployed:", await stealth.getAddress());
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
