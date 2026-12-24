// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "@openzeppelin/contracts/utils/math/Math.sol";
import "./DeepToken.sol";

interface INonfungiblePositionManager {
    struct MintParams {
        address token0;
        address token1;
        uint24 fee;
        int24 tickLower;
        int24 tickUpper;
        uint256 amount0Desired;
        uint256 amount1Desired;
        uint256 amount0Min;
        uint256 amount1Min;
        address recipient;
        uint256 deadline;
    }

    struct CollectParams {
        uint256 tokenId;
        address recipient;
        uint128 amount0Max;
        uint128 amount1Max;
    }

    function createAndInitializePoolIfNecessary(
        address token0,
        address token1,
        uint24 fee,
        uint160 sqrtPriceX96
    ) external payable returns (address pool);

    function mint(MintParams calldata params)
        external
        payable
        returns (uint256 tokenId, uint128 liquidity, uint256 amount0, uint256 amount1);

    function collect(CollectParams calldata params)
        external
        payable
        returns (uint256 amount0, uint256 amount1);
}

interface ISwapRouter02 {
    struct ExactInputSingleParams {
        address tokenIn;
        address tokenOut;
        uint24 fee;
        address recipient;
        uint256 amountIn;
        uint256 amountOutMinimum;
        uint160 sqrtPriceLimitX96;
    }

    function exactInputSingle(ExactInputSingleParams calldata params)
        external
        payable
        returns (uint256 amountOut);
}

/// @title MeridianV3Factory
/// @notice Launches tokens directly onto official Uniswap V3 on Ink Mainnet with a single-sided
///         zero-ETH-required bonding curve (Clanker/Montra style) so every token is immediately
///         tradeable on Uniswap V3 and auto-indexed by DexScreener from swap #1.
contract MeridianV3Factory is Ownable {
    using SafeERC20 for IERC20;

    uint24 public constant POOL_FEE = 10_000; // 1.00% LP fee
    int24 public constant TICK_SPACING = 200;
    int24 public constant MIN_USABLE_TICK = -887_200;
    int24 public constant MAX_USABLE_TICK = 887_200;
    address public constant DEAD = 0x000000000000000000000000000000000000dEaD;

    INonfungiblePositionManager public immutable positionManager;
    ISwapRouter02 public immutable swapRouter;
    address public treasury;

    struct AnchorMarket {
        address token;
        string symbol;
        string name;
        uint256 defaultVirtualReserve; // target opening MCAP in anchor raw units
        bool active;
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
        uint256 lpTokenId;
        int24 initTick;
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
        uint256 initialAnchorIn;
        uint256 minFirstBuyOut;
    }

    mapping(address => AnchorMarket) public anchors;
    address[] public anchorList;

    LaunchedToken[] public allTokens;
    mapping(address => uint256) public tokenIndexPlusOne;
    mapping(address => address[]) public tokenFeeRecipients;
    mapping(address => uint16[]) public tokenFeeSharesBps;
    mapping(address => uint256) public tokenAnchorFeesClaimed;
    mapping(address => uint256) public tokenBurnedFromFees;

    event AnchorAdded(address indexed anchorToken, string symbol, string name, uint256 defaultVirtualReserve);
    event TokenLaunched(
        address indexed token,
        address indexed pool,
        address indexed anchorToken,
        address creator,
        string name,
        string symbol,
        uint256 lpTokenId,
        int24 initTick
    );
    event FeesCollected(address indexed token, uint256 anchorFees, uint256 tokenFeesBurned);

    constructor(
        address positionManager_,
        address swapRouter_,
        address treasury_
    ) Ownable(msg.sender) {
        require(positionManager_ != address(0) && swapRouter_ != address(0), "Zero V3 addr");
        require(treasury_ != address(0), "Zero treasury");
        positionManager = INonfungiblePositionManager(positionManager_);
        swapRouter = ISwapRouter02(swapRouter_);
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
        if (!anchors[anchorToken_].active) {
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

    function setTreasury(address treasury_) external onlyOwner {
        require(treasury_ != address(0), "Zero treasury");
        treasury = treasury_;
    }

    function launchWith(LaunchParams calldata p) external returns (address tokenAddr, address poolAddr) {
        require(bytes(p.name).length > 0 && bytes(p.name).length <= 48, "Bad name");
        require(bytes(p.symbol).length > 0 && bytes(p.symbol).length <= 16, "Bad symbol");

        AnchorMarket memory market = anchors[p.anchorToken];
        require(market.active, "Anchor not supported");

        uint256 supply = p.totalSupply == 0 ? 1_000_000_000 * 1e18 : p.totalSupply;
        require(supply >= 1_000_000 * 1e18 && supply <= 1_000_000_000_000_000 * 1e18, "Bad supply");

        // 1) Deploy plain fixed-supply ERC-20 token minted to this factory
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

        // 2) Compute token0 / token1 order & single-sided bonding-curve ticks
        bool tokenIs0 = tokenAddr < p.anchorToken;
        address token0 = tokenIs0 ? tokenAddr : p.anchorToken;
        address token1 = tokenIs0 ? p.anchorToken : tokenAddr;

        uint160 targetSqrt = _computeSqrtPriceX96(
            tokenIs0 ? supply : market.defaultVirtualReserve,
            tokenIs0 ? market.defaultVirtualReserve : supply
        );
        int24 initTick = _nearestUsableTick(targetSqrt);
        if (tokenIs0 && initTick >= MAX_USABLE_TICK - TICK_SPACING) {
            initTick = MAX_USABLE_TICK - 2 * TICK_SPACING;
        }
        if (!tokenIs0 && initTick <= MIN_USABLE_TICK + TICK_SPACING) {
            initTick = MIN_USABLE_TICK + 2 * TICK_SPACING;
        }
        uint160 initSqrtPriceX96 = _getSqrtRatioAtTick(initTick);

        // 3) Create & initialize real Uniswap V3 pool on Ink Mainnet
        poolAddr = positionManager.createAndInitializePoolIfNecessary(
            token0,
            token1,
            POOL_FEE,
            initSqrtPriceX96
        );
        token.setPool(poolAddr);

        // 4) Mint permanently-locked single-sided V3 LP bonding curve (100% token, 0 anchor required)
        IERC20(tokenAddr).forceApprove(address(positionManager), supply);

        int24 tickLower = tokenIs0 ? (initTick + TICK_SPACING) : MIN_USABLE_TICK;
        int24 tickUpper = tokenIs0 ? MAX_USABLE_TICK : (initTick - TICK_SPACING);

        (uint256 lpTokenId, , , ) = positionManager.mint(
            INonfungiblePositionManager.MintParams({
                token0: token0,
                token1: token1,
                fee: POOL_FEE,
                tickLower: tickLower,
                tickUpper: tickUpper,
                amount0Desired: tokenIs0 ? supply : 0,
                amount1Desired: tokenIs0 ? 0 : supply,
                amount0Min: 0,
                amount1Min: 0,
                recipient: address(this),
                deadline: block.timestamp
            })
        );

        // Burn any tiny rounding dust left in factory so 100% supply is in pool
        uint256 dust = IERC20(tokenAddr).balanceOf(address(this));
        if (dust > 0) {
            IERC20(tokenAddr).safeTransfer(DEAD, dust);
        }

        // 5) Save fee recipient splits
        if (p.feeRecipients.length > 0 && p.feeRecipients.length == p.feeSharesBps.length) {
            uint256 sumBps;
            for (uint256 i = 0; i < p.feeRecipients.length; i++) {
                require(p.feeRecipients[i] != address(0), "Zero recipient");
                sumBps += p.feeSharesBps[i];
                tokenFeeRecipients[tokenAddr].push(p.feeRecipients[i]);
                tokenFeeSharesBps[tokenAddr].push(p.feeSharesBps[i]);
            }
            require(sumBps == 10_000, "Shares must sum 10000");
        } else {
            tokenFeeRecipients[tokenAddr].push(msg.sender);
            tokenFeeSharesBps[tokenAddr].push(10_000);
        }

        // 6) Record token
        allTokens.push(
            LaunchedToken({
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
                tradeFeeBps: 100, // 1.00% Uniswap V3 LP fee
                feeMode: p.feeMode,
                antiSnipe: p.antiSnipe,
                lpTokenId: lpTokenId,
                initTick: initTick
            })
        );
        tokenIndexPlusOne[tokenAddr] = allTokens.length;

        // 7) Optional atomic first buy directly on Uniswap V3 (triggers DexScreener indexing immediately!)
        if (p.initialAnchorIn > 0) {
            IERC20(p.anchorToken).safeTransferFrom(msg.sender, address(this), p.initialAnchorIn);
            IERC20(p.anchorToken).forceApprove(address(swapRouter), p.initialAnchorIn);
            swapRouter.exactInputSingle(
                ISwapRouter02.ExactInputSingleParams({
                    tokenIn: p.anchorToken,
                    tokenOut: tokenAddr,
                    fee: POOL_FEE,
                    recipient: msg.sender,
                    amountIn: p.initialAnchorIn,
                    amountOutMinimum: p.minFirstBuyOut,
                    sqrtPriceLimitX96: 0
                })
            );
        }

        emit TokenLaunched(tokenAddr, poolAddr, p.anchorToken, msg.sender, p.name, p.symbol, lpTokenId, initTick);
    }

    /// @notice Collect accrued Uniswap V3 LP fees: burns token fees and distributes anchor fees (80% creator/splits, 20% treasury)
    function collectFees(address tokenAddr) external returns (uint256 anchorCollected, uint256 tokenCollected) {
        uint256 idxPlus = tokenIndexPlusOne[tokenAddr];
        require(idxPlus > 0, "Unknown token");
        LaunchedToken storage info = allTokens[idxPlus - 1];

        (uint256 amount0, uint256 amount1) = positionManager.collect(
            INonfungiblePositionManager.CollectParams({
                tokenId: info.lpTokenId,
                recipient: address(this),
                amount0Max: type(uint128).max,
                amount1Max: type(uint128).max
            })
        );

        bool tokenIs0 = tokenAddr < info.anchorToken;
        tokenCollected = tokenIs0 ? amount0 : amount1;
        anchorCollected = tokenIs0 ? amount1 : amount0;

        if (tokenCollected > 0) {
            tokenBurnedFromFees[tokenAddr] += tokenCollected;
            IERC20(tokenAddr).safeTransfer(DEAD, tokenCollected);
        }

        if (anchorCollected > 0) {
            tokenAnchorFeesClaimed[tokenAddr] += anchorCollected;
            uint256 treasuryCut = (anchorCollected * 2_000) / 10_000; // 20% protocol
            uint256 creatorCut = anchorCollected - treasuryCut;      // 80% creator / splits

            if (treasuryCut > 0) {
                IERC20(info.anchorToken).safeTransfer(treasury, treasuryCut);
            }

            if (creatorCut > 0) {
                address[] storage recs = tokenFeeRecipients[tokenAddr];
                uint16[] storage shares = tokenFeeSharesBps[tokenAddr];
                uint256 distributed;
                for (uint256 i = 0; i < recs.length; i++) {
                    uint256 part = i == recs.length - 1
                        ? (creatorCut - distributed)
                        : (creatorCut * shares[i]) / 10_000;
                    if (part > 0) {
                        distributed += part;
                        IERC20(info.anchorToken).safeTransfer(recs[i], part);
                    }
                }
            }
        }

        emit FeesCollected(tokenAddr, anchorCollected, tokenCollected);
    }

    function getAllTokens() external view returns (LaunchedToken[] memory) {
        return allTokens;
    }

    function getTokenCount() external view returns (uint256) {
        return allTokens.length;
    }

    function getAnchorList() external view returns (address[] memory) {
        return anchorList;
    }

    // ─── Internal Uniswap V3 Math ─────────────────────────────────────────────

    function _computeSqrtPriceX96(uint256 amount0, uint256 amount1) internal pure returns (uint160) {
        uint256 s0 = amount0 <= type(uint256).max / 1e18
            ? Math.sqrt(amount0 * 1e18)
            : Math.sqrt(amount0) * 1e9;
        uint256 s1 = amount1 <= type(uint256).max / 1e18
            ? Math.sqrt(amount1 * 1e18)
            : Math.sqrt(amount1) * 1e9;
        if (s0 == 0) s0 = 1;
        uint256 val = Math.mulDiv(s1, uint256(1) << 96, s0);
        uint160 minSqrt = 4295128740;
        uint160 maxSqrt = 1461446703485210103287273052203988822378723970341;
        if (val < minSqrt) return minSqrt;
        if (val > maxSqrt) return maxSqrt;
        return uint160(val);
    }

    function _nearestUsableTick(uint160 targetSqrt) internal pure returns (int24) {
        int24 lo = MIN_USABLE_TICK / TICK_SPACING;
        int24 hi = MAX_USABLE_TICK / TICK_SPACING;
        while (lo < hi) {
            int24 mid = lo + ((hi - lo) / 2);
            if (_getSqrtRatioAtTick(mid * TICK_SPACING) < targetSqrt) {
                lo = mid + 1;
            } else {
                hi = mid;
            }
        }
        return lo * TICK_SPACING;
    }

    /// @dev Standard Uniswap V3 TickMath.getSqrtRatioAtTick
    function _getSqrtRatioAtTick(int24 tick) internal pure returns (uint160 sqrtPriceX96) {
        unchecked {
            uint256 absTick = tick < 0 ? uint256(-int256(tick)) : uint256(int256(tick));
            require(absTick <= 887272, "T");

            uint256 ratio = absTick & 0x1 != 0
                ? 0xfffcb933bd6fad37aa2d162d1a594001
                : 0x100000000000000000000000000000000;
            if (absTick & 0x2 != 0) ratio = (ratio * 0xfff97272373d413259a46990580e213a) >> 128;
            if (absTick & 0x4 != 0) ratio = (ratio * 0xfff2e50f5f656932ef12357cf3c7fdcc) >> 128;
            if (absTick & 0x8 != 0) ratio = (ratio * 0xffe5caca7e10e4e61c3624eaa0941cd0) >> 128;
            if (absTick & 0x10 != 0) ratio = (ratio * 0xffcb9843d60f6159c9db58835c926644) >> 128;
            if (absTick & 0x20 != 0) ratio = (ratio * 0xff973b41fa98c081472e6896dfb254c0) >> 128;
            if (absTick & 0x40 != 0) ratio = (ratio * 0xff2ea16466c96a3843ec78b326b52861) >> 128;
            if (absTick & 0x80 != 0) ratio = (ratio * 0xfe5dee046a99a2a811c461f1969c3053) >> 128;
            if (absTick & 0x100 != 0) ratio = (ratio * 0xfcbe86c7900a88aedcffc83b479aa3a4) >> 128;
            if (absTick & 0x200 != 0) ratio = (ratio * 0xf987a7253ac413176f2b074cf7815e54) >> 128;
            if (absTick & 0x400 != 0) ratio = (ratio * 0xf3392b0822b70005940c7a398e4b70f3) >> 128;
            if (absTick & 0x800 != 0) ratio = (ratio * 0xe7159475a2c29b7443b29c7fa6e889d9) >> 128;
            if (absTick & 0x1000 != 0) ratio = (ratio * 0xd097f3bdfd2022b8845ad8f792aa5825) >> 128;
            if (absTick & 0x2000 != 0) ratio = (ratio * 0xa9f746462d870fdf8a65dc1f90e061e5) >> 128;
            if (absTick & 0x4000 != 0) ratio = (ratio * 0x70d869a156d2a1b890bb3df62baf32f7) >> 128;
            if (absTick & 0x8000 != 0) ratio = (ratio * 0x31be135f97d08fd981231505542fcfa6) >> 128;
            if (absTick & 0x10000 != 0) ratio = (ratio * 0x9aa508b5b7a84e1c677de54f3e99bc9) >> 128;
            if (absTick & 0x20000 != 0) ratio = (ratio * 0x5d6af8dedb81196699c329225ee604) >> 128;
            if (absTick & 0x40000 != 0) ratio = (ratio * 0x2216e584f5fa1ea926041bedfe98) >> 128;
            if (absTick & 0x80000 != 0) ratio = (ratio * 0x48a170391f7dc42444e8fa2) >> 128;

            if (tick > 0) ratio = type(uint256).max / ratio;
            sqrtPriceX96 = uint160((ratio >> 32) + (ratio % (1 << 32) == 0 ? 0 : 1));
        }
    }
}
