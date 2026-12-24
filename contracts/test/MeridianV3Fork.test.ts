import { expect } from "chai";
import { ethers, network } from "hardhat";

const INK_WETH = "0x4200000000000000000000000000000000000006";
const INK_USDC = "0x2D270e6886d130D724215A266106e6832161EAEd";
const INK_NPM = "0xC0836E5B058BBE22ae2266e1AC488A1A0fD8DCE8";
const INK_ROUTER = "0x177778F19E89dD1012BdBe603F144088A95C4B53";
const INK_QUOTER = "0x96b572D2d880cf2Fa2563651BD23ADE6f5516652";

describe("MeridianV3Factory on Ink Mainnet Fork", function () {
  it("launches a single-sided V3 bonding curve token, buys, sells, and collects fees", async function () {
    await network.provider.request({
      method: "hardhat_reset",
      params: [{ forking: { jsonRpcUrl: "https://rpc-gel.inkonchain.com" } }],
    });

    const [deployer, trader] = await ethers.getSigners();
    const Factory = await ethers.getContractFactory("MeridianV3Factory");
    const factory = await Factory.deploy(INK_NPM, INK_ROUTER, deployer.address);
    await factory.waitForDeployment();

    // Register WETH ($4,000 opening MCAP = 1.6 ETH) & USDC (4,000 USDC)
    await (await factory.addAnchor(INK_WETH, "ETH", "Ethereum", ethers.parseEther("1.6"))).wait();
    await (await factory.addAnchor(INK_USDC, "USDC", "USD Coin", ethers.parseUnits("4000", 6))).wait();

    // Wrap 0.05 ETH for deployer (first buy) and 0.05 ETH for trader
    const weth = new ethers.Contract(
      INK_WETH,
      [
        "function deposit() payable",
        "function approve(address,uint256) returns (bool)",
        "function balanceOf(address) view returns (uint256)",
      ],
      deployer
    );
    await (await weth.deposit({ value: ethers.parseEther("0.05") })).wait();
    await (await weth.approve(await factory.getAddress(), ethers.parseEther("0.05"))).wait();

    // Launch with atomic first buy of 0.01 ETH (~$25)
    const tx = await factory.launchWith({
      name: "Meridian V3 Test",
      symbol: "MV3",
      imageURI: "data:image/jpeg;base64,/9j/4AAQ",
      description: "DexScreener-native V3 launch",
      socials: "{}",
      anchorToken: INK_WETH,
      totalSupply: ethers.parseEther("1000000000"),
      tradeFeeBps: 100,
      feeMode: 1,
      feeRecipients: [deployer.address],
      feeSharesBps: [10000],
      antiSnipe: false,
      initialAnchorIn: ethers.parseEther("0.01"),
      minFirstBuyOut: 0n,
    });
    const receipt = await tx.wait();
    expect(receipt?.status).to.equal(1);

    const all = await factory.getAllTokens();
    expect(all.length).to.equal(1);
    const info = all[0];
    console.log("Launched V3 token:", info.token, "V3 Pool:", info.pool, "LP NFT:", info.lpTokenId.toString(), "initTick:", info.initTick);

    const token = await ethers.getContractAt("DeepToken", info.token);
    const firstBuyBal = await token.balanceOf(deployer.address);
    console.log("Deployer first-buy token balance:", ethers.formatEther(firstBuyBal));
    expect(firstBuyBal).to.be.gt(0n);

    // Trader buys 0.02 ETH worth on official Uniswap V3 SwapRouter02
    const wethTrader = weth.connect(trader) as any;
    await (await wethTrader.deposit({ value: ethers.parseEther("0.02") })).wait();
    await (await wethTrader.approve(INK_ROUTER, ethers.parseEther("0.02"))).wait();

    const router = new ethers.Contract(
      INK_ROUTER,
      [
        "function exactInputSingle((address tokenIn,address tokenOut,uint24 fee,address recipient,uint256 amountIn,uint256 amountOutMinimum,uint160 sqrtPriceLimitX96)) payable returns (uint256)",
      ],
      trader
    );
    await (
      await router.exactInputSingle({
        tokenIn: INK_WETH,
        tokenOut: info.token,
        fee: 10000,
        recipient: trader.address,
        amountIn: ethers.parseEther("0.02"),
        amountOutMinimum: 0n,
        sqrtPriceLimitX96: 0n,
      })
    ).wait();

    const traderBal = await token.balanceOf(trader.address);
    console.log("Trader bought:", ethers.formatEther(traderBal), "MV3");
    expect(traderBal).to.be.gt(0n);

    // Trader sells half back to WETH on Uniswap V3
    const sellAmt = traderBal / 2n;
    await (await token.connect(trader).approve(INK_ROUTER, sellAmt)).wait();
    const wethBefore = await weth.balanceOf(trader.address);
    await (
      await router.exactInputSingle({
        tokenIn: info.token,
        tokenOut: INK_WETH,
        fee: 10000,
        recipient: trader.address,
        amountIn: sellAmt,
        amountOutMinimum: 0n,
        sqrtPriceLimitX96: 0n,
      })
    ).wait();
    const wethAfter = await weth.balanceOf(trader.address);
    console.log("Trader sold half for:", ethers.formatEther(wethAfter - wethBefore), "WETH");
    expect(wethAfter).to.be.gt(wethBefore);

    // Collect LP fees from locked V3 NFT
    await (await factory.collectFees(info.token)).wait();
    const claimed = await factory.tokenAnchorFeesClaimed(info.token);
    const burned = await factory.tokenBurnedFromFees(info.token);
    console.log("Collected fees -> WETH:", ethers.formatEther(claimed), "Burned MV3:", ethers.formatEther(burned));
    expect(claimed).to.be.gt(0n);
    expect(burned).to.be.gt(0n);

    // Also test USDC pair (6 decimals!)
    await (
      await factory.launchWith({
        name: "USDC Pair Test",
        symbol: "UV3",
        imageURI: "",
        description: "",
        socials: "{}",
        anchorToken: INK_USDC,
        totalSupply: ethers.parseEther("1000000000"),
        tradeFeeBps: 100,
        feeMode: 1,
        feeRecipients: [deployer.address],
        feeSharesBps: [10000],
        antiSnipe: false,
        initialAnchorIn: 0n,
        minFirstBuyOut: 0n,
      })
    ).wait();
    const all2 = await factory.getAllTokens();
    expect(all2.length).to.equal(2);
    console.log("USDC pair launched cleanly! Pool:", all2[1].pool, "initTick:", all2[1].initTick);
  });
});
