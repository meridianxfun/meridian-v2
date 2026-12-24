import { expect } from "chai";
import { ethers } from "hardhat";
import {
  mineV4HookSalt,
  MERIDIAN_V4_HOOK_FLAGS,
  V4_HOOK_ALL_FLAGS_MASK,
} from "../scripts/mine-v4-hook-salt";

describe("MeridianV4Hook CREATE2 Address Miner", function () {
  it("mines a CREATE2 salt and deploys MeridianV4Hook at an address matching exact Uniswap V4 BEFORE_SWAP | AFTER_SWAP bits (0x00C0)", async function () {
    const [owner, treasury, verifier, burnSink] = await ethers.getSigners();

    const MockPM = await ethers.getContractFactory("MockV4PoolManager");
    const pm = await MockPM.deploy();
    const pmAddr = await pm.getAddress();

    const Create2Factory = await ethers.getContractFactory("MeridianCreate2Deployer");
    const create2Deployer = await Create2Factory.deploy();
    const create2Addr = await create2Deployer.getAddress();

    const HookFactory = await ethers.getContractFactory("MeridianV4Hook");
    const initCode = ethers.concat([
      HookFactory.bytecode,
      HookFactory.interface.encodeDeploy([
        pmAddr,
        treasury.address,
        burnSink.address,
        verifier.address,
        owner.address,
      ]),
    ]);
    const initCodeHash = ethers.keccak256(initCode);

    const mined = mineV4HookSalt(create2Addr, initCodeHash, MERIDIAN_V4_HOOK_FLAGS);
    expect(BigInt(mined.hookAddress) & V4_HOOK_ALL_FLAGS_MASK).to.equal(MERIDIAN_V4_HOOK_FLAGS);

    await expect(create2Deployer.connect(owner).deploy(mined.salt, initCode))
      .to.emit(create2Deployer, "Deployed")
      .withArgs(mined.hookAddress, mined.salt);

    const hook = HookFactory.attach(mined.hookAddress) as any;
    expect(await hook.poolManager()).to.equal(pmAddr);
    expect(await hook.protocolTreasury()).to.equal(treasury.address);
    expect(await hook.holdersFallbackSink()).to.equal(burnSink.address);
    expect(await hook.socialVerifier()).to.equal(verifier.address);
    expect(await hook.owner()).to.equal(owner.address);
  });
});
