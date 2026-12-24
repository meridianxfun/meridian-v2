import { expect } from "chai";
import { ethers } from "hardhat";
import { time } from "@nomicfoundation/hardhat-network-helpers";

describe("MeridianStaking Dual Rewards (WETH + $MRDN)", function () {
  it("handles instant, streaming, and owner withdraw for both WETH and $MRDN without touching staked principal or earned rewards", async function () {
    const [owner, alice, bob] = await ethers.getSigners();

    const Token = await ethers.getContractFactory("AnchorToken");
    const mrdn = await Token.deploy("Meridian", "MRDN", 100000000, ethers.parseEther("1000"), true, owner.address);
    const weth = await Token.deploy("Wrapped Ether", "WETH", 200000000000n, ethers.parseEther("10"), true, owner.address);
    await mrdn.mint(owner.address, ethers.parseEther("1000000000"));
    await weth.mint(owner.address, ethers.parseEther("1000"));

    const Staking = await ethers.getContractFactory("MeridianStaking");
    const staking = await Staking.deploy(await mrdn.getAddress(), await weth.getAddress(), owner.address);

    // Fund alice & bob with $MRDN
    await mrdn.transfer(alice.address, ethers.parseEther("1000"));
    await mrdn.transfer(bob.address, ethers.parseEther("3000"));

    // Alice stakes 1000, Bob stakes 3000 (25% / 75%)
    await mrdn.connect(alice).approve(await staking.getAddress(), ethers.MaxUint256);
    await mrdn.connect(bob).approve(await staking.getAddress(), ethers.MaxUint256);
    await staking.connect(alice).stake(ethers.parseEther("1000"));
    await staking.connect(bob).stake(ethers.parseEther("3000"));

    // Instant WETH (4 WETH) + Instant $MRDN (400 MRDN)
    await weth.approve(await staking.getAddress(), ethers.MaxUint256);
    await mrdn.approve(await staking.getAddress(), ethers.MaxUint256);
    await staking.distributeRewards(ethers.parseEther("4"));
    await staking.distributeMrdnRewards(ethers.parseEther("400"));

    expect(await staking.pendingRewards(alice.address)).to.equal(ethers.parseEther("1"));
    expect(await staking.pendingRewards(bob.address)).to.equal(ethers.parseEther("3"));
    expect(await staking.pendingMrdnRewards(alice.address)).to.equal(ethers.parseEther("100"));
    expect(await staking.pendingMrdnRewards(bob.address)).to.equal(ethers.parseEther("300"));
    expect(await staking.undistributedRewards()).to.equal(0n);
    expect(await staking.undistributedMrdnRewards()).to.equal(0n);

    // Fund 1000-second streams: 10 WETH + 1000 MRDN
    await staking.fundRewardStream(ethers.parseEther("10"), 1000);
    await staking.fundMrdnRewardStream(ethers.parseEther("1000"), 1000);

    // Advance 500s (~half streamed)
    await time.increase(500);

    const ownerWethBefore = await weth.balanceOf(owner.address);
    const ownerMrdnBefore = await mrdn.balanceOf(owner.address);

    // Owner withdraws remaining un-distributed WETH & $MRDN
    await staking.withdrawUndistributedRewards(owner.address, 0);
    await staking.withdrawUndistributedMrdnRewards(owner.address, 0);

    const ownerWethGot = (await weth.balanceOf(owner.address)) - ownerWethBefore;
    const ownerMrdnGot = (await mrdn.balanceOf(owner.address)) - ownerMrdnBefore;

    // Owner should recover ~5 WETH and ~500 MRDN (never touching 4000 staked MRDN or earned rewards)
    expect(ownerWethGot).to.be.closeTo(ethers.parseEther("5"), ethers.parseEther("0.1"));
    expect(ownerMrdnGot).to.be.closeTo(ethers.parseEther("500"), ethers.parseEther("10"));

    // Alice claims both, Bob exits (unstake + claim both)
    const aliceWethBefore = await weth.balanceOf(alice.address);
    const aliceMrdnBefore = await mrdn.balanceOf(alice.address);
    await staking.connect(alice).claim();
    expect((await weth.balanceOf(alice.address)) - aliceWethBefore).to.be.closeTo(ethers.parseEther("2.25"), ethers.parseEther("0.05"));
    expect((await mrdn.balanceOf(alice.address)) - aliceMrdnBefore).to.be.closeTo(ethers.parseEther("225"), ethers.parseEther("5"));

    const bobWethBefore = await weth.balanceOf(bob.address);
    const bobMrdnBefore = await mrdn.balanceOf(bob.address);
    await staking.connect(bob).exit();
    expect((await weth.balanceOf(bob.address)) - bobWethBefore).to.be.closeTo(ethers.parseEther("6.75"), ethers.parseEther("0.1"));
    expect((await mrdn.balanceOf(bob.address)) - bobMrdnBefore).to.be.closeTo(ethers.parseEther("3675"), ethers.parseEther("15"));

    // Alice unstakes her 1000 MRDN cleanly
    await staking.connect(alice).unstake(ethers.parseEther("1000"));
    expect(await staking.totalStaked()).to.equal(0n);
  });
});
