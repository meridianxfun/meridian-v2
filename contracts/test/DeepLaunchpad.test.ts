import { expect } from "chai";
import { ethers } from "hardhat";

describe("DEEP Launchpad & DeepX Vaults", function () {
  it("launches a stock-anchored token, swaps buy/sell, and cycles fees (burn + creator + treasury)", async function () {
    const [owner, treasury, creator, trader] = await ethers.getSigners();

    const AnchorToken = await ethers.getContractFactory("AnchorToken");
    const nvda = await AnchorToken.deploy(
      "NVIDIA Stock Token",
      "NVDA",
      135_00000000n,
      ethers.parseEther("100"),
      true,
      owner.address
    );

    const DeepFactory = await ethers.getContractFactory("DeepFactory");
    const factory = await DeepFactory.deploy(treasury.address, owner.address);

    await factory.addAnchor(
      await nvda.getAddress(),
      "NVDA",
      "NVIDIA",
      ethers.parseEther("500")
    );

    // Creator claims faucet and launches with initial buy
    await nvda.connect(creator).faucet();
    await nvda.connect(creator).approve(await factory.getAddress(), ethers.parseEther("10"));

    const tx = await factory
      .connect(creator)
      .launchToken(
        "Artificial Inu",
        "AI",
        "https://example.com/ai.png",
        "Anchored to NVIDIA on Ink",
        "https://x.com/deepink",
        await nvda.getAddress(),
        ethers.parseEther("10")
      );
    await tx.wait();

    const tokens = await factory.getAllTokens();
    expect(tokens.length).to.equal(1);
    expect(tokens[0].symbol).to.equal("AI");

    const token = await ethers.getContractAt("DeepToken", tokens[0].token);
    const pool = await ethers.getContractAt("DeepPool", tokens[0].pool);

    const creatorBal = await token.balanceOf(creator.address);
    expect(creatorBal).to.be.gt(0n);

    // Trader claims faucet, buys, then sells half
    await nvda.connect(trader).faucet();
    await nvda.connect(trader).approve(await pool.getAddress(), ethers.parseEther("25"));

    const priceBefore = await pool.spotPriceE18();
    await pool.connect(trader).buy(ethers.parseEther("25"), 0n);
    const priceAfterBuy = await pool.spotPriceE18();
    expect(priceAfterBuy).to.be.gt(priceBefore);

    const traderTokenBal = await token.balanceOf(trader.address);
    expect(traderTokenBal).to.be.gt(0n);

    const sellAmount = traderTokenBal / 2n;
    await token.connect(trader).approve(await pool.getAddress(), sellAmount);
    await pool.connect(trader).sell(sellAmount, 0n);

    const priceAfterSell = await pool.spotPriceE18();
    expect(priceAfterSell).to.be.lt(priceAfterBuy);

    // Permissionless cycleFees burns tokens & pays creator + treasury
    const treasuryBefore = await nvda.balanceOf(treasury.address);
    const creatorAnchorBefore = await nvda.balanceOf(creator.address);
    const deadBefore = await token.balanceOf("0x000000000000000000000000000000000000dEaD");

    await pool.connect(trader).cycleFees();

    expect(await nvda.balanceOf(treasury.address)).to.be.gt(treasuryBefore);
    expect(await nvda.balanceOf(creator.address)).to.be.gt(creatorAnchorBefore);
    expect(await token.balanceOf("0x000000000000000000000000000000000000dEaD")).to.be.gt(deadBefore);
    expect(await pool.totalTokensBurned()).to.be.gt(0n);
  });

  it("creates DeepX leveraged vaults, mints, rebalances 3x NAV, and redeems", async function () {
    const [owner, treasury, user] = await ethers.getSigners();

    const AnchorToken = await ethers.getContractFactory("AnchorToken");
    const nvda = await AnchorToken.deploy(
      "NVIDIA Stock Token",
      "NVDA",
      135_00000000n,
      ethers.parseEther("100"),
      true,
      owner.address
    );

    const VaultFactory = await ethers.getContractFactory("DeepXVaultFactory");
    const vFactory = await VaultFactory.deploy(treasury.address, owner.address);

    await vFactory.createVault(
      "NVDA 3x Long",
      "NVDAx3L",
      await nvda.getAddress(),
      "NVDA",
      3,
      ethers.parseEther("5000"),
      ethers.parseEther("1"),
      135_00000000n
    );

    const vaults = await vFactory.getAllVaults();
    expect(vaults.length).to.equal(1);

    const vault = await ethers.getContractAt("DeepXVault", vaults[0].vault);

    // User mints shares
    await nvda.connect(user).faucet();
    await nvda.connect(user).approve(await vault.getAddress(), ethers.parseEther("50"));
    await vault.connect(user).mint(ethers.parseEther("50"));

    const shares = await vault.balanceOf(user.address);
    expect(shares).to.be.gt(ethers.parseEther("49"));

    // Underlying rises +10% -> 3x vault NAV rises +30%
    await vault.rebalance(148_50000000n);
    const newNav = await vault.navPerShareE18();
    expect(newNav).to.equal(ethers.parseEther("1.3"));

    // Redeem half
    const userAnchorBefore = await nvda.balanceOf(user.address);
    await vault.connect(user).redeem(shares / 2n);
    expect(await nvda.balanceOf(user.address)).to.be.gt(userAnchorBefore);
  });
});
