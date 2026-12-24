import { expect } from "chai";
import { ethers } from "hardhat";

describe("MeridianStealthRegistry (EIP-5564 / EIP-6538 Stealth Engine)", function () {
  it("registers a 66-byte stealth meta-address and rejects malformed lengths", async function () {
    const [creator] = await ethers.getSigners();
    const Registry = await ethers.getContractFactory("MeridianStealthRegistry");
    const registry = await Registry.deploy();

    const validMeta = ethers.hexlify(ethers.randomBytes(66));
    await expect(registry.connect(creator).registerStealthMetaAddress(1, validMeta))
      .to.emit(registry, "StealthMetaAddressSet")
      .withArgs(creator.address, 1, validMeta);

    expect(await registry.stealthMetaAddresses(creator.address, 1)).to.equal(validMeta);

    const invalidMeta = ethers.hexlify(ethers.randomBytes(32));
    await expect(
      registry.connect(creator).registerStealthMetaAddress(1, invalidMeta)
    ).to.be.revertedWithCustomError(registry, "InvalidMetaAddressLength");
  });

  it("atomically routes native ETH and ERC-20 payouts to one-time stealth addresses with announcements", async function () {
    const [sender, stealthWallet] = await ethers.getSigners();
    const Registry = await ethers.getContractFactory("MeridianStealthRegistry");
    const registry = await Registry.deploy();

    const ephemeralPubKey = ethers.hexlify(ethers.randomBytes(33));
    const viewTagMeta = "0xab";

    const beforeEth = await ethers.provider.getBalance(stealthWallet.address);
    await expect(
      registry
        .connect(sender)
        .sendEthToStealth(stealthWallet.address, ephemeralPubKey, viewTagMeta, {
          value: ethers.parseEther("0.25"),
        })
    )
      .to.emit(registry, "Announcement")
      .withArgs(1, stealthWallet.address, sender.address, ephemeralPubKey, viewTagMeta);

    const afterEth = await ethers.provider.getBalance(stealthWallet.address);
    expect(afterEth - beforeEth).to.equal(ethers.parseEther("0.25"));
    expect(await registry.totalAnnouncements()).to.equal(1n);

    // Also verify ERC-20 stealth transfer
    const Quote = await ethers.getContractFactory("AnchorToken");
    const quote = await Quote.deploy(
      "Mock USDC",
      "mUSDC",
      1_00000000n,
      ethers.parseEther("1000000"),
      true,
      sender.address
    );
    await quote.connect(sender).faucet();
    const sendAmt = ethers.parseEther("50");
    await quote.connect(sender).approve(await registry.getAddress(), sendAmt);

    await expect(
      registry
        .connect(sender)
        .sendTokenToStealth(
          await quote.getAddress(),
          stealthWallet.address,
          sendAmt,
          ephemeralPubKey,
          viewTagMeta
        )
    )
      .to.emit(registry, "Announcement")
      .withArgs(1, stealthWallet.address, sender.address, ephemeralPubKey, viewTagMeta);

    expect(await quote.balanceOf(stealthWallet.address)).to.equal(sendAmt);
    expect(await registry.totalAnnouncements()).to.equal(2n);
  });
});
