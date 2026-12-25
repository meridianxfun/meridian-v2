// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "@openzeppelin/contracts/utils/Strings.sol";
import "@openzeppelin/contracts/utils/Base64.sol";

/**
 * @title MeridianGenesisPass
 * @notice 333-supply Genesis Pass for MERIDIAN on Ink Mainnet (Chain ID 57073).
 *         Supports dual minting: burn $MRDN directly to 0x...dEaD or mint with Native ETH.
 *         3-tier 3D Luxury Titanium Pass artwork (FOUNDER, VANGUARD, GENESIS) with on-chain JSON metadata.
 */
contract MeridianGenesisPass is ERC721, Ownable, ReentrancyGuard {
    using SafeERC20 for IERC20;
    using Strings for uint256;

    uint256 public constant MAX_SUPPLY = 333;
    uint256 public constant MAX_PER_WALLET = 2;
    address public constant BURN_SINK = 0x000000000000000000000000000000000000dEaD;

    IERC20 public immutable mrdn;
    address public treasury;

    uint256 public ethMintPrice = 0.005 ether;
    uint256 public mrdnBurnPrice = 1_000_000 ether; // 1,000,000 $MRDN burned to 0x...dEaD
    string public imageBaseURI = "https://meridianx.fun/nft/genesis/";

    uint256 public totalSupply;
    uint256 public totalMrdnBurned;
    bool public mintActive = true;

    mapping(address => uint256) public mintedByWallet;

    event GenesisPassMinted(
        address indexed minter,
        uint256 indexed firstTokenId,
        uint256 quantity,
        bool paidWithMrdn,
        uint256 amountPaid
    );
    event PricesUpdated(uint256 ethMintPrice, uint256 mrdnBurnPrice);
    event MintStatusUpdated(bool active);
    event TreasuryUpdated(address indexed treasury);
    event ImageBaseURIUpdated(string imageBaseURI);

    error MintNotActive();
    error InvalidQuantity();
    error MaxSupplyExceeded();
    error WalletLimitExceeded();
    error IncorrectEthValue();
    error ZeroAddress();
    error EthTransferFailed();

    constructor(address _mrdn, address _treasury)
        ERC721("MERIDIAN Genesis Pass", "MRDNP")
        Ownable(msg.sender)
    {
        if (_mrdn == address(0) || _treasury == address(0)) revert ZeroAddress();
        mrdn = IERC20(_mrdn);
        treasury = _treasury;
    }

    /**
     * @notice Mint Genesis Pass(es) by burning $MRDN permanently to 0x000...dEaD.
     */
    function mintWithMRDN(uint256 quantity) external nonReentrant {
        if (!mintActive) revert MintNotActive();
        if (quantity == 0) revert InvalidQuantity();
        if (totalSupply + quantity > MAX_SUPPLY) revert MaxSupplyExceeded();
        if (mintedByWallet[msg.sender] + quantity > MAX_PER_WALLET) revert WalletLimitExceeded();

        uint256 burnAmount = mrdnBurnPrice * quantity;
        mintedByWallet[msg.sender] += quantity;
        totalMrdnBurned += burnAmount;

        mrdn.safeTransferFrom(msg.sender, BURN_SINK, burnAmount);

        uint256 firstId = _mintBatch(msg.sender, quantity);
        emit GenesisPassMinted(msg.sender, firstId, quantity, true, burnAmount);
    }

    /**
     * @notice Mint Genesis Pass(es) with Native ETH on Ink Mainnet.
     */
    function mintWithETH(uint256 quantity) external payable nonReentrant {
        if (!mintActive) revert MintNotActive();
        if (quantity == 0) revert InvalidQuantity();
        if (totalSupply + quantity > MAX_SUPPLY) revert MaxSupplyExceeded();
        if (mintedByWallet[msg.sender] + quantity > MAX_PER_WALLET) revert WalletLimitExceeded();

        uint256 cost = ethMintPrice * quantity;
        if (msg.value != cost) revert IncorrectEthValue();

        mintedByWallet[msg.sender] += quantity;

        uint256 firstId = _mintBatch(msg.sender, quantity);

        (bool ok, ) = payable(treasury).call{value: msg.value}("");
        if (!ok) revert EthTransferFailed();

        emit GenesisPassMinted(msg.sender, firstId, quantity, false, cost);
    }

    /**
     * @notice Owner reserve / community airdrop for Ink Builders, partners & early supporters.
     */
    function ownerMint(address to, uint256 quantity) external onlyOwner {
        if (to == address(0)) revert ZeroAddress();
        if (quantity == 0) revert InvalidQuantity();
        if (totalSupply + quantity > MAX_SUPPLY) revert MaxSupplyExceeded();

        uint256 firstId = _mintBatch(to, quantity);
        emit GenesisPassMinted(to, firstId, quantity, false, 0);
    }

    function setMintActive(bool active) external onlyOwner {
        mintActive = active;
        emit MintStatusUpdated(active);
    }

    function setPrices(uint256 _ethMintPrice, uint256 _mrdnBurnPrice) external onlyOwner {
        ethMintPrice = _ethMintPrice;
        mrdnBurnPrice = _mrdnBurnPrice;
        emit PricesUpdated(_ethMintPrice, _mrdnBurnPrice);
    }

    function setTreasury(address _treasury) external onlyOwner {
        if (_treasury == address(0)) revert ZeroAddress();
        treasury = _treasury;
        emit TreasuryUpdated(_treasury);
    }

    function setImageBaseURI(string calldata _imageBaseURI) external onlyOwner {
        imageBaseURI = _imageBaseURI;
        emit ImageBaseURIUpdated(_imageBaseURI);
    }

    function _mintBatch(address to, uint256 quantity) internal returns (uint256 firstId) {
        firstId = totalSupply + 1;
        for (uint256 i = 0; i < quantity; i++) {
            totalSupply += 1;
            _safeMint(to, totalSupply);
        }
    }

    function _tierInfo(uint256 tokenId)
        internal
        pure
        returns (string memory tierName, string memory imageFile, string memory material)
    {
        if (tokenId <= 33) {
            return ("FOUNDER", "founder.png", "24K Gold & Obsidian Titanium");
        }
        if (tokenId <= 111) {
            return ("VANGUARD", "vanguard.png", "Holographic Emerald & Obsidian Titanium");
        }
        return ("GENESIS", "genesis.png", "Forged Carbon, Mint & Ink Titanium");
    }

    function _pad3(uint256 n) internal pure returns (string memory) {
        if (n < 10) return string(abi.encodePacked("00", n.toString()));
        if (n < 100) return string(abi.encodePacked("0", n.toString()));
        return n.toString();
    }

    function tokenURI(uint256 tokenId) public view override returns (string memory) {
        _requireOwned(tokenId);
        (string memory tierName, string memory imageFile, string memory material) = _tierInfo(tokenId);
        string memory serial = _pad3(tokenId);

        string memory json = string(
            abi.encodePacked(
                '{"name":"MERIDIAN Genesis Pass #',
                serial,
                '","description":"Official 333-supply 3D Titanium Genesis Pass for MERIDIAN on Ink Mainnet (Chain ID 57073). Unlocks Genesis Pass profile & leaderboard badges, early access to MERIDIAN Wallet & Pro features, and creator perks at meridianx.fun.","external_url":"https://meridianx.fun/mint","image":"',
                imageBaseURI,
                imageFile,
                '","attributes":[{"trait_type":"Tier","value":"',
                tierName,
                '"},{"trait_type":"Material","value":"',
                material,
                '"},{"trait_type":"Edition","value":"Genesis 333"},{"trait_type":"Network","value":"Ink Mainnet (57073)"}]}'
            )
        );

        return string(abi.encodePacked("data:application/json;base64,", Base64.encode(bytes(json))));
    }

    function contractURI() external view returns (string memory) {
        string memory json = string(
            abi.encodePacked(
                '{"name":"MERIDIAN Genesis Pass","description":"333-supply 3D Titanium Genesis Pass on Ink Mainnet. Mint by burning $MRDN to 0x...dEaD or with Native ETH.","image":"',
                imageBaseURI,
                'collection.png","external_link":"https://meridianx.fun/mint"}'
            )
        );
        return string(abi.encodePacked("data:application/json;base64,", Base64.encode(bytes(json))));
    }
}
