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
 *         100% on-chain SVG artwork & metadata.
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
        returns (string memory tierName, string memory accentHex, string memory glowHex)
    {
        if (tokenId <= 33) {
            return ("FOUNDER", "#F59E0B", "#D97706");
        }
        if (tokenId <= 111) {
            return ("VANGUARD", "#10B981", "#059669");
        }
        return ("GENESIS", "#34D399", "#10B981");
    }

    function _pad3(uint256 n) internal pure returns (string memory) {
        if (n < 10) return string(abi.encodePacked("00", n.toString()));
        if (n < 100) return string(abi.encodePacked("0", n.toString()));
        return n.toString();
    }

    function buildSVG(uint256 tokenId) public pure returns (string memory) {
        (string memory tierName, string memory accent, string memory glow) = _tierInfo(tokenId);
        string memory serial = _pad3(tokenId);

        string memory part1 = string(
            abi.encodePacked(
                '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" width="600" height="600">',
                '<defs>',
                '<radialGradient id="g" cx="50%" cy="32%" r="65%">',
                '<stop offset="0%" stop-color="', glow, '" stop-opacity="0.28"/>',
                '<stop offset="100%" stop-color="#0B0D12" stop-opacity="0"/>',
                '</radialGradient>',
                '</defs>',
                '<rect width="600" height="600" rx="44" fill="#0B0D12"/>',
                '<rect width="600" height="600" rx="44" fill="url(#g)"/>',
                '<rect x="18" y="18" width="564" height="564" rx="34" fill="none" stroke="', accent, '" stroke-opacity="0.45" stroke-width="2"/>'
            )
        );

        string memory part2 = string(
            abi.encodePacked(
                '<rect x="44" y="44" width="166" height="34" rx="17" fill="#FFFFFF" fill-opacity="0.06" stroke="', accent, '" stroke-opacity="0.55"/>',
                '<circle cx="64" cy="61" r="5" fill="', accent, '"/>',
                '<text x="79" y="66" fill="#F9FAFB" font-family="monospace" font-size="13" font-weight="700" letter-spacing="2">', tierName, '</text>',
                '<text x="556" y="66" text-anchor="end" fill="#9CA3AF" font-family="monospace" font-size="14" font-weight="700">#', serial, ' / 333</text>',
                '<g transform="translate(212, 146)">',
                '<rect width="176" height="176" rx="44" fill="#11141C" stroke="', accent, '" stroke-opacity="0.45" stroke-width="2"/>',
                '<circle cx="88" cy="88" r="50" fill="none" stroke="#FFFFFF" stroke-width="7"/>',
                '<ellipse cx="88" cy="88" rx="22" ry="50" fill="none" stroke="#FFFFFF" stroke-width="5.5"/>',
                '<line x1="38" y1="88" x2="138" y2="88" stroke="#FFFFFF" stroke-width="5.5"/>',
                '<circle cx="88" cy="88" r="9.5" fill="', accent, '"/>',
                '</g>'
            )
        );

        string memory part3 = string(
            abi.encodePacked(
                '<text x="300" y="388" text-anchor="middle" fill="#FFFFFF" font-family="sans-serif" font-size="34" font-weight="700" letter-spacing="6">MERIDIAN</text>',
                '<text x="300" y="424" text-anchor="middle" fill="', accent, '" font-family="monospace" font-size="16" font-weight="700" letter-spacing="4">GENESIS PASS</text>',
                '<line x1="60" y1="472" x2="540" y2="472" stroke="#FFFFFF" stroke-opacity="0.12" stroke-width="1"/>',
                '<text x="60" y="514" fill="#9CA3AF" font-family="monospace" font-size="13">INK MAINNET &#183; 57073</text>',
                '<text x="540" y="514" text-anchor="end" fill="#E5E7EB" font-family="monospace" font-size="13">meridianx.fun</text>',
                '<text x="60" y="544" fill="#6B7280" font-family="monospace" font-size="12">UNISWAP V4 &#183; XSTOCKS &#183; .INK</text>',
                '</svg>'
            )
        );

        return string(abi.encodePacked(part1, part2, part3));
    }

    function tokenURI(uint256 tokenId) public view override returns (string memory) {
        _requireOwned(tokenId);
        (string memory tierName, , ) = _tierInfo(tokenId);
        string memory serial = _pad3(tokenId);
        string memory svg = buildSVG(tokenId);

        string memory json = string(
            abi.encodePacked(
                '{"name":"MERIDIAN Genesis Pass #',
                serial,
                '","description":"Official 333-supply Genesis Pass for MERIDIAN on Ink Mainnet (Chain ID 57073). Unlocks Genesis Pass profile & leaderboard badges, early access to MERIDIAN Wallet & Pro features, and creator perks at meridianx.fun.","external_url":"https://meridianx.fun/mint","image":"data:image/svg+xml;base64,',
                Base64.encode(bytes(svg)),
                '","attributes":[{"trait_type":"Tier","value":"',
                tierName,
                '"},{"trait_type":"Edition","value":"Genesis 333"},{"trait_type":"Network","value":"Ink Mainnet (57073)"}]}'
            )
        );

        return string(abi.encodePacked("data:application/json;base64,", Base64.encode(bytes(json))));
    }

    function contractURI() external pure returns (string memory) {
        string memory json = '{"name":"MERIDIAN Genesis Pass","description":"333-supply Genesis Pass on Ink Mainnet. Mint by burning $MRDN to 0x...dEaD or with Native ETH.","external_link":"https://meridianx.fun/mint"}';
        return string(abi.encodePacked("data:application/json;base64,", Base64.encode(bytes(json))));
    }
}
