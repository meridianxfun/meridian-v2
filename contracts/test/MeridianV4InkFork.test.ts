import { expect } from "chai";
import { ethers, network } from "hardhat";
import {
  mineV4HookSalt,
  MERIDIAN_V4_HOOK_FLAGS,
  V4_HOOK_ALL_FLAGS_MASK,
} from "../scripts/mine-v4-hook-salt";

const INK_MAINNET_RPC = "https://rpc-gel.inkonchain.com";
const INK_V4_POOL_MANAGER = "0x360e68faccca8ca495c1b759fd9eee466db9fb32";
const BURN_SINK = "0x000000000000000000000000000000000000dEaD";

describe("MERIDIAN V4 — Ink Mainnet Live Fork E2E (Native ETH + Single-Sided LP + Live Swap)", function () {
  this.timeout(120_000);

  before(async function () {
    await network.provider.request({
      method: "hardhat_reset",
      params: [
        {
          forking: {
            jsonRpcUrl: INK_MAINNET_RPC,
          },
        },
      ],
    });
  });

  it("launches a native-ETH V4 token with single-sided LP via unlock() and executes a live ETH -> Token swap on Ink PoolManager", async function () {
    const [deployer, creator, trader, treasury, verifier] = await ethers.getSigners();

    // Confirm live Ink PoolManager bytecode is present on the fork
    const pmCode = await ethers.provider.getCode(INK_V4_POOL_MANAGER);
    expect(pmCode.length).to.be.greaterThan(1000);

    // 1. Deploy CREATE2 factory + mine & deploy MeridianV4Hook at exact 0x00C0 V4 permission bits
    const Create2Factory = await ethers.getContractFactory("MeridianCreate2Deployer");
    const create2Deployer = await Create2Factory.deploy();
    const create2Addr = await create2Deployer.getAddress();

    const HookFactory = await ethers.getContractFactory("MeridianV4Hook");
    const hookInitCode = ethers.concat([
      HookFactory.bytecode,
      HookFactory.interface.encodeDeploy([
        INK_V4_POOL_MANAGER,
        treasury.address,
        BURN_SINK,
        verifier.address,
        deployer.address,
      ]),
    ]);
    const mined = mineV4HookSalt(
      create2Addr,
      ethers.keccak256(hookInitCode),
      MERIDIAN_V4_HOOK_FLAGS
    );
    expect(BigInt(mined.hookAddress) & V4_HOOK_ALL_FLAGS_MASK).to.equal(MERIDIAN_V4_HOOK_FLAGS);

    await (await create2Deployer.deploy(mined.salt, hookInitCode)).wait();
    const hook = HookFactory.attach(mined.hookAddress) as any;

    // 2. Deploy MeridianV4Factory pointing directly to Ink's LIVE PoolManager (no PositionManager!)
    const V4Factory = await ethers.getContractFactory("MeridianV4Factory");
    const v4Factory = await V4Factory.deploy(INK_V4_POOL_MANAGER, mined.hookAddress);
    const v4FactoryAddr = await v4Factory.getAddress();
    await (await hook.setFactory(v4FactoryAddr)).wait();

    // 3. Atomically launch a token paired with NATIVE ETH (quoteToken = address(0)) + single-sided LP!
    //    Since ETH is currency0 (address(0)) and Token is currency1:
    //    Initial price = 1:1 (tick 0). Single-sided Token (currency1) sits strictly BELOW tick 0:
    //    tickLower = -60000, tickUpper = -60 (zero ETH needed to mint LP!).
    const sqrtPrice1to1 = 79228162514264337593543950336n;
    const socialHash = await hook.computeSocialHash("x", "meridianfun");

    const launchTx = await v4Factory.connect(creator).launchTokenV4WithLiquidity(
      {
        name: "Meridian V4 Native ETH",
        symbol: "MV4E",
        imageURI: "https://meridianx.fun/logo.png",
        description: "Single-tx native ETH V4 launch on Ink PoolManager",
        totalSupply: ethers.parseEther("1000000000"),
        quoteToken: ethers.ZeroAddress, // Native ETH!
        initialSqrtPriceX96: sqrtPrice1to1,
        baseFee: 10_000, // 1%
        antiSnipe: true,
        creatorRecipient: creator.address,
        socialHash,
        socials: JSON.stringify({ feeSocialPlatform: "x", feeSocialHandle: "meridianfun" }),
      },
      -60000, // tickLower (divisible by 60)
      -60,    // tickUpper (strictly < tick 0 => 100% single-sided currency1 token!)
      ethers.parseEther("10000") // liquidityDelta
    );
    await launchTx.wait();

    const rec = await v4Factory.launches(0);
    expect(rec.quoteToken).to.equal(ethers.ZeroAddress);
    expect(rec.liquidity).to.equal(ethers.parseEther("10000"));

    // 4. Execute a REAL LIVE SWAP: trader sends 0.1 Native ETH -> buys MV4E directly through Ink's PoolManager!
    const poolKey = {
      currency0: ethers.ZeroAddress,
      currency1: rec.token,
      fee: 0x800000, // DYNAMIC_FEE_FLAG
      tickSpacing: 60,
      hooks: mined.hookAddress,
    };

    const tokenContract = await ethers.getContractAt("DeepToken", rec.token);
    const balBefore = await tokenContract.balanceOf(trader.address);
    expect(balBefore).to.equal(0n);

    const swapTx = await v4Factory
      .connect(trader)
      .swapExactIn(poolKey, true, ethers.parseEther("0.1"), 1n, {
        value: ethers.parseEther("0.1"),
      });
    await swapTx.wait();

    const balAfter = await tokenContract.balanceOf(trader.address);
    console.log(
      "LIVE INK V4 SWAP RESULT: 0.1 Native ETH ->",
      ethers.formatEther(balAfter),
      "MV4E (with live 25% dynamic anti-snipe hook!)"
    );
    expect(balAfter).to.be.greaterThan(0n);

    // 5. Verify MeridianV4Hook.afterSwap recorded the swap count on-chain!
    expect(await hook.poolSwapCount(rec.poolId)).to.equal(1n);
  });
});
