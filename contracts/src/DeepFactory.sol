// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "./DeepToken.sol";
import "./DeepPool.sol";

/// @title DeepFactory
/// @notice Permissionless Montra-style launchpad factory for xStock-anchored tokens on Ink Chain
contract DeepFactory is Ownable {
    using SafeERC20 for IERC20;

    uint256 public constant MIN_SUPPLY = 1_000_000_000 * 1e18;              // 1B
    uint256 public constant MAX_SUPPLY = 1_000_000_000_000_000 * 1e18;      // 1Q

    struct AnchorMarket {
        address token;
        string symbol;
        string name;
        uint256 defaultVirtualReserve;
        bool active;
    }

    struct LaunchParams {
        string name;
        string symbol;
        string imageURI;
        string description;
        string socials;
        address anchorToken;
        uint256 totalSupply;
        uint16 tradeFeeBps;
        uint8 feeMode;
        address[] feeRecipients;
        uint16[] feeSharesBps;
        bool antiSnipe;
        uint256 initialBuyAnchor;
        uint256 minFirstBuyOut;
    }

    struct LaunchedToken {
        address token;
        address pool;
        address anchorToken;
        address creator;
        string name;
        string symbol;
        string imageURI;
        string description;
        string socials;
        uint256 createdAt;
        uint256 totalSupply;
        uint16 tradeFeeBps;
        uint8 feeMode;
        bool antiSnipe;
    }

    address public treasury;
    address[] public anchorList;
    mapping(address => AnchorMarket) public anchors;

    address[] public allTokens;
    mapping(address => LaunchedToken) public tokenInfo;

    event AnchorAdded(address indexed anchorToken, string symbol, string name, uint256 defaultVirtualReserve);
    event AnchorStatusUpdated(address indexed anchorToken, bool active);
    event TokenLaunched(
        address indexed token,
        address indexed pool,
        address indexed anchorToken,
        address creator,
        string name,
        string symbol
    );

    constructor(address treasury_, address initialOwner_) Ownable(initialOwner_) {
        require(treasury_ != address(0), "Zero treasury");
        treasury = treasury_;
    }

    function addAnchor(
        address anchorToken_,
        string calldata symbol_,
        string calldata name_,
        uint256 defaultVirtualReserve_
    ) external onlyOwner {
        require(anchorToken_ != address(0), "Zero anchor");
        require(defaultVirtualReserve_ > 0, "Zero virtual reserve");
        if (anchors[anchorToken_].token == address(0)) {
            anchorList.push(anchorToken_);
        }
        anchors[anchorToken_] = AnchorMarket({
            token: anchorToken_,
            symbol: symbol_,
            name: name_,
            defaultVirtualReserve: defaultVirtualReserve_,
            active: true
        });
        emit AnchorAdded(anchorToken_, symbol_, name_, defaultVirtualReserve_);
    }

    function setAnchorActive(address anchorToken_, bool active_) external onlyOwner {
        require(anchors[anchorToken_].token != address(0), "Unknown anchor");
        anchors[anchorToken_].active = active_;
        emit AnchorStatusUpdated(anchorToken_, active_);
    }

    function setTreasury(address treasury_) external onlyOwner {
        require(treasury_ != address(0), "Zero treasury");
        treasury = treasury_;
    }

    /// @notice Montra-style full launch with custom supply, fee tier, recipient splits, anti-snipe, and atomic first buy
    function launchWith(LaunchParams calldata p) external returns (address tokenAddr, address poolAddr) {
        return _launch(p);
    }

    /// @notice Backward-compatible simple launch (1B supply, 1% fee, burn/holders mode, anti-snipe off)
    function launchToken(
        string calldata name_,
        string calldata symbol_,
        string calldata imageURI_,
        string calldata description_,
        string calldata socials_,
        address anchorToken_,
        uint256 initialBuyAnchor
    ) external returns (address tokenAddr, address poolAddr) {
        address[] memory recips = new address[](1);
        recips[0] = msg.sender;
        uint16[] memory shares = new uint16[](1);
        shares[0] = 10_000;

        LaunchParams memory p = LaunchParams({
            name: name_,
            symbol: symbol_,
            imageURI: imageURI_,
            description: description_,
            socials: socials_,
            anchorToken: anchorToken_,
            totalSupply: MIN_SUPPLY,
            tradeFeeBps: 100,
            feeMode: 1,
            feeRecipients: recips,
            feeSharesBps: shares,
            antiSnipe: false,
            initialBuyAnchor: initialBuyAnchor,
            minFirstBuyOut: 0
        });
        return _launch(p);
    }

    function _launch(LaunchParams memory p) internal returns (address tokenAddr, address poolAddr) {
        AnchorMarket memory anchor = anchors[p.anchorToken];
        require(anchor.active, "Anchor not active");
        require(bytes(p.name).length > 0 && bytes(p.symbol).length > 0, "Empty name/symbol");

        uint256 supply = p.totalSupply == 0 ? MIN_SUPPLY : p.totalSupply;
        require(supply >= MIN_SUPPLY && supply <= MAX_SUPPLY, "Supply out of range");

        uint16 feeBps = p.tradeFeeBps == 0 ? 100 : p.tradeFeeBps;
        require(feeBps >= 100 && feeBps <= 1000, "Fee out of range");

        DeepToken token = new DeepToken(
            p.name,
            p.symbol,
            p.imageURI,
            p.description,
            p.socials,
            msg.sender,
            p.anchorToken,
            supply
        );
        tokenAddr = address(token);

        DeepPool pool = new DeepPool(
            tokenAddr,
            p.anchorToken,
            msg.sender,
            treasury,
            anchor.defaultVirtualReserve,
            supply,
            feeBps,
            p.feeMode,
            p.feeRecipients,
            p.feeSharesBps,
            p.antiSnipe
        );
        poolAddr = address(pool);

        token.setPool(poolAddr);
        IERC20(tokenAddr).safeTransfer(poolAddr, supply);

        LaunchedToken memory info = LaunchedToken({
            token: tokenAddr,
            pool: poolAddr,
            anchorToken: p.anchorToken,
            creator: msg.sender,
            name: p.name,
            symbol: p.symbol,
            imageURI: p.imageURI,
            description: p.description,
            socials: p.socials,
            createdAt: block.timestamp,
            totalSupply: supply,
            tradeFeeBps: feeBps,
            feeMode: p.feeMode,
            antiSnipe: p.antiSnipe
        });

        allTokens.push(tokenAddr);
        tokenInfo[tokenAddr] = info;

        emit TokenLaunched(tokenAddr, poolAddr, p.anchorToken, msg.sender, p.name, p.symbol);

        if (p.initialBuyAnchor > 0) {
            IERC20(p.anchorToken).safeTransferFrom(msg.sender, address(this), p.initialBuyAnchor);
            IERC20(p.anchorToken).forceApprove(poolAddr, p.initialBuyAnchor);
            uint256 bought = pool.buy(p.initialBuyAnchor, p.minFirstBuyOut);
            IERC20(tokenAddr).safeTransfer(msg.sender, bought);
        }
    }

    function getAnchorCount() external view returns (uint256) {
        return anchorList.length;
    }

    function getAllAnchors() external view returns (AnchorMarket[] memory list) {
        list = new AnchorMarket[](anchorList.length);
        for (uint256 i = 0; i < anchorList.length; i++) {
            list[i] = anchors[anchorList[i]];
        }
    }

    function getTokenCount() external view returns (uint256) {
        return allTokens.length;
    }

    function getAllTokens() external view returns (LaunchedToken[] memory list) {
        list = new LaunchedToken[](allTokens.length);
        for (uint256 i = 0; i < allTokens.length; i++) {
            list[i] = tokenInfo[allTokens[i]];
        }
    }
}
