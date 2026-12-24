import { expect } from "chai";
import { ethers } from "hardhat";
import { time } from "@nomicfoundation/hardhat-network-helpers";

describe("MeridianV4Hook & MeridianV4Factory", function () {
  const OVERRIDE_FEE_FLAG = 0x400000;
  const DYNAMIC_FEE_FLAG = 0x800000;

  async function deployFixture() {
    const [owner, creator, socialCreator, other, treasury, fallbackSink, verifier] =
      await ethers.getSigners();

    const MockPM = await ethers.getContractFactory("MockV4PoolManager");
    const poolManager = await MockPM.deploy();

    const Quote = await ethers.getContractFactory("AnchorToken");
    const quoteToken = await Quote.deploy(
      "Mock USDC",
      "mUSDC",
      1_00000000n,
      ethers.parseEther("1000000"),
      true,
      owner.address
    );
    await quoteToken.connect(owner).faucet();

    const Hook = await ethers.getContractFactory("MeridianV4Hook");
    const hook = await Hook.deploy(
      await poolManager.getAddress(),
      treasury.address,
      fallbackSink.address,
      verifier.address,
      owner.address
    );

    const Factory = await ethers.getContractFactory("MeridianV4Factory");
    const factory = await Factory.deploy(await poolManager.getAddress(), await hook.getAddress());
    await hook.setFactory(await factory.getAddress());

    return {
      owner,
      creator,
      socialCreator,
      other,
      treasury,
      fallbackSink,
      verifier,
      poolManager,
      quoteToken,
      hook,
      factory,
    };
  }

  it("launches a V4 token and decays dynamic anti-snipe fee from 25% down to base 1%", async function () {
    const { creator, poolManager, quoteToken, hook, factory } = await deployFixture();

    const tx = await factory.connect(creator).launchTokenV4({
      name: "Meridian V4 Test",
      symbol: "MV4",
      imageURI: "",
      description: "V4 dynamic hook test",
      totalSupply: ethers.parseEther("1000000000"),
      quoteToken: await quoteToken.getAddress(),
      initialSqrtPriceX96: 79228162514264337593543950336n, // 1:1
      baseFee: 10_000, // 1%
      antiSnipe: true,
      creatorRecipient: creator.address,
      socialHash: ethers.ZeroHash,
      socials: "",
    });
    await tx.wait();

    expect(await factory.totalLaunches()).to.equal(1n);
    const rec = await factory.launches(0);
    const tokenAddr = rec.token;
    const quoteAddr = await quoteToken.getAddress();
    const [c0, c1] =
      tokenAddr.toLowerCase() < quoteAddr.toLowerCase()
        ? [tokenAddr, quoteAddr]
        : [quoteAddr, tokenAddr];

    const key = {
      currency0: c0,
      currency1: c1,
      fee: DYNAMIC_FEE_FLAG,
      tickSpacing: 60,
      hooks: await hook.getAddress(),
    };

    // At launch (t = 0), anti-snipe fee should be 25% (250_000)
    expect(await hook.getCurrentFee(rec.poolId)).to.equal(250_000n);

    // Mid-window (~30s), fee should decay to ~13% (130_000)
    await time.increase(30);
    const midFee = await hook.getCurrentFee(rec.poolId);
    expect(midFee).to.be.closeTo(130_000n, 8_000n);

    // After 60s, fee settles at immutable baseFee (10_000 = 1%)
    await time.increase(35);
    expect(await hook.getCurrentFee(rec.poolId)).to.equal(10_000n);

    // PoolManager beforeSwap returns fee | OVERRIDE_FEE_FLAG and afterSwap increments count
    const params = { zeroForOne: true, amountSpecified: -1000n, sqrtPriceLimitX96: 0n };
    const [, , feeWithFlag] = await poolManager.simulateBeforeSwap.staticCall(key, params);
    expect(feeWithFlag).to.equal(BigInt(10_000 | OVERRIDE_FEE_FLAG));

    await poolManager.simulateAfterSwap(key, params);
    expect(await hook.poolSwapCount(rec.poolId)).to.equal(1n);
  });

  it("blocks non-PoolManager callers from invoking beforeSwap", async function () {
    const { other, quoteToken, hook } = await deployFixture();
    const key = {
      currency0: await quoteToken.getAddress(),
      currency1: other.address,
      fee: DYNAMIC_FEE_FLAG,
      tickSpacing: 60,
      hooks: await hook.getAddress(),
    };
    const params = { zeroForOne: true, amountSpecified: -100n, sqrtPriceLimitX96: 0n };
    await expect(hook.connect(other).beforeSwap(other.address, key, params, "0x")).to.be.revertedWithCustomError(
      hook,
      "OnlyPoolManager"
    );
  });

  it("supports 72h Social Claims Escrow for X/Kick/Twitch/GitHub and sweeps unclaimed fees after expiry", async function () {
    const { owner, creator, socialCreator, other, fallbackSink, verifier, quoteToken, hook, factory } =
      await deployFixture();

    // 1) Claimed within 72h (e.g., X @meridianfun)
    const xHash = await hook.computeSocialHash("x", "meridianfun");
    await factory.connect(creator).launchTokenV4({
      name: "Social Token A",
      symbol: "SOCA",
      imageURI: "",
      description: "",
      totalSupply: ethers.parseEther("1000000000"),
      quoteToken: await quoteToken.getAddress(),
      initialSqrtPriceX96: 79228162514264337593543950336n,
      baseFee: 10_000,
      antiSnipe: false,
      creatorRecipient: ethers.ZeroAddress,
      socialHash: xHash,
      socials: JSON.stringify({ feeSocialPlatform: "x", feeSocialHandle: "meridianfun" }),
    });
    const recA = await factory.launches(0);

    const feeAmt = ethers.parseEther("250");
    await quoteToken.connect(owner).approve(await hook.getAddress(), feeAmt);
    await hook.connect(owner).depositSocialFees(recA.poolId, await quoteToken.getAddress(), feeAmt);

    // Verified X creator binds payout wallet within 72h and claims
    await hook.connect(verifier).registerVerifiedSocialWallet(recA.poolId, socialCreator.address);
    await hook.connect(socialCreator).claimSocialFees(recA.poolId, await quoteToken.getAddress());
    expect(await quoteToken.balanceOf(socialCreator.address)).to.equal(feeAmt);

    // 2) Unclaimed after 72h (e.g., Kick @streamer) -> swept to holders/burn sink
    const kickHash = await hook.computeSocialHash("kick", "streamer");
    await factory.connect(creator).launchTokenV4({
      name: "Social Token B",
      symbol: "SOCB",
      imageURI: "",
      description: "",
      totalSupply: ethers.parseEther("1000000000"),
      quoteToken: await quoteToken.getAddress(),
      initialSqrtPriceX96: 79228162514264337593543950336n,
      baseFee: 20_000,
      antiSnipe: false,
      creatorRecipient: ethers.ZeroAddress,
      socialHash: kickHash,
      socials: JSON.stringify({ feeSocialPlatform: "kick", feeSocialHandle: "streamer" }),
    });
    const recB = await factory.launches(1);

    const feeAmtB = ethers.parseEther("100");
    await quoteToken.connect(owner).approve(await hook.getAddress(), feeAmtB);
    await hook.connect(owner).depositSocialFees(recB.poolId, await quoteToken.getAddress(), feeAmtB);

    // Cannot sweep before 72h
    await expect(
      hook.connect(other).sweepExpiredSocialFees(recB.poolId, await quoteToken.getAddress())
    ).to.be.revertedWithCustomError(hook, "ClaimWindowActive");

    // Advance past 72h -> anyone can sweep to holders/burn sink
    await time.increase(72 * 3600 + 10);
    await hook.connect(other).sweepExpiredSocialFees(recB.poolId, await quoteToken.getAddress());
    expect(await quoteToken.balanceOf(fallbackSink.address)).to.equal(feeAmtB);
  });
});
