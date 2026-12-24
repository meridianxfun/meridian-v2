// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import { IERC20 } from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import { SafeERC20 } from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import { ReentrancyGuard } from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import { DeepToken } from "./DeepToken.sol";
import {
    Currency,
    PoolId,
    PoolIdLibrary,
    PoolKey,
    BalanceDelta,
    BalanceDeltaLibrary,
    ModifyLiquidityParams,
    SwapParams,
    IUnlockCallback,
    IPoolManager
} from "./interfaces/IUniswapV4.sol";
import { MeridianV4Hook } from "./MeridianV4Hook.sol";

/// @title MeridianV4Factory
/// @notice Simple, single-transaction Uniswap V4 token launcher & direct swapper for MERIDIAN on Ink Mainnet.
///
/// Key simplicity upgrades (zero PositionManager NFT overhead):
///   1. Supports native ETH directly as quoteToken = address(0) (Uniswap V4 native currency0).
///   2. Atomically mints & locks single-sided launch liquidity directly via PoolManager.unlock() -> modifyLiquidity() + settle().
///   3. Exposes direct swapExactIn() on the same unlockCallback so native ETH <-> Token swaps work out-of-the-box.
contract MeridianV4Factory is IUnlockCallback, ReentrancyGuard {
    using PoolIdLibrary for PoolKey;
    using BalanceDeltaLibrary for BalanceDelta;
    using SafeERC20 for IERC20;

    uint24 public constant DYNAMIC_FEE_FLAG = 0x800000;
    int24 public constant DEFAULT_TICK_SPACING = 60;
    int24 public constant MIN_USABLE_TICK = -887220; // divisible by 60
    int24 public constant MAX_USABLE_TICK = 887220;  // divisible by 60

    uint160 public constant MIN_SQRT_PRICE_PLUS_ONE = 4295128740;
    uint160 public constant MAX_SQRT_PRICE_MINUS_ONE =
        1461446703485210103287273052203988822378723970341;

    IPoolManager public immutable poolManager;
    MeridianV4Hook public immutable hook;

    struct LaunchRecordV4 {
        address token;
        address quoteToken; // address(0) for native ETH
        PoolId poolId;
        address creator;
        uint24 baseFee;
        bool antiSnipe;
        bytes32 socialHash;
        string socials;
        int24 tickLower;
        int24 tickUpper;
        uint128 liquidity;
        uint64 launchedAt;
    }

    LaunchRecordV4[] public launches;
    mapping(address => uint256) public tokenToLaunchIndex;

    event TokenLaunchedV4(
        address indexed token,
        address indexed quoteToken,
        PoolId indexed poolId,
        address creator,
        string name,
        string symbol,
        uint256 totalSupply,
        uint24 baseFee,
        bool antiSnipe,
        bytes32 socialHash,
        string socials
    );

    event SwappedV4(
        PoolId indexed poolId,
        address indexed trader,
        bool zeroForOne,
        int128 amount0Delta,
        int128 amount1Delta
    );

    error InvalidParams();
    error OnlyPoolManager();
    error SlippageExceeded();
    error EthRefundFailed();

    enum CallbackAction {
        MINT_SINGLE_SIDED_LP,
        SWAP_EXACT_IN
    }

    constructor(address _poolManager, address _hook) {
        if (_poolManager == address(0) || _hook == address(0)) revert InvalidParams();
        poolManager = IPoolManager(_poolManager);
        hook = MeridianV4Hook(_hook);
    }

    struct LaunchParamsV4 {
        string name;
        string symbol;
        string imageURI;
        string description;
        uint256 totalSupply;
        address quoteToken; // address(0) = native ETH on Ink!
        uint160 initialSqrtPriceX96;
        uint24 baseFee; // hundredths of a bip (10_000 = 1%)
        bool antiSnipe;
        address creatorRecipient; // 0x0 if routing to socialHash
        bytes32 socialHash; // optional keccak256("x:handle" | "kick:handle" | "twitch:handle" | "github:handle")
        string socials; // JSON metadata
    }

    /// @notice Launches a plain ERC-20 token and initializes its Uniswap V4 pool (backwards-compatible entry point).
    function launchTokenV4(
        LaunchParamsV4 calldata p
    ) external nonReentrant returns (address tokenAddr, PoolId poolId) {
        return _launch(p, 0, 0, 0);
    }

    /// @notice Atomically deploys the token, initializes the V4 pool on PoolManager, AND mints single-sided launch LP in 1 tx.
    ///         No PositionManager NFT required — LP is locked directly inside PoolManager owned by MeridianV4Factory.
    function launchTokenV4WithLiquidity(
        LaunchParamsV4 calldata p,
        int24 tickLower,
        int24 tickUpper,
        uint128 liquidity
    ) external nonReentrant returns (address tokenAddr, PoolId poolId) {
        if (liquidity == 0 || tickLower >= tickUpper) revert InvalidParams();
        return _launch(p, tickLower, tickUpper, liquidity);
    }

    function _launch(
        LaunchParamsV4 calldata p,
        int24 tickLower,
        int24 tickUpper,
        uint128 liquidity
    ) internal returns (address tokenAddr, PoolId poolId) {
        if (bytes(p.name).length == 0 || bytes(p.symbol).length == 0) revert InvalidParams();
        if (p.totalSupply == 0 || p.initialSqrtPriceX96 == 0) revert InvalidParams();

        DeepToken token = new DeepToken(
            p.name,
            p.symbol,
            p.imageURI,
            p.description,
            p.socials,
            msg.sender,
            p.quoteToken,
            p.totalSupply
        );
        tokenAddr = address(token);

        // Native ETH is address(0), so when quoteToken == address(0), currency0 is always ETH and currency1 is tokenAddr.
        (address c0, address c1) = tokenAddr < p.quoteToken
            ? (tokenAddr, p.quoteToken)
            : (p.quoteToken, tokenAddr);

        PoolKey memory key = PoolKey({
            currency0: Currency.wrap(c0),
            currency1: Currency.wrap(c1),
            fee: DYNAMIC_FEE_FLAG,
            tickSpacing: DEFAULT_TICK_SPACING,
            hooks: address(hook)
        });

        poolId = hook.registerPool(key, p.baseFee, p.antiSnipe, p.creatorRecipient, p.socialHash);
        poolManager.initialize(key, p.initialSqrtPriceX96);

        if (liquidity > 0) {
            poolManager.unlock(
                abi.encode(CallbackAction.MINT_SINGLE_SIDED_LP, key, tickLower, tickUpper, liquidity)
            );
        }

        uint256 idx = launches.length;
        launches.push(
            LaunchRecordV4({
                token: tokenAddr,
                quoteToken: p.quoteToken,
                poolId: poolId,
                creator: msg.sender,
                baseFee: p.baseFee,
                antiSnipe: p.antiSnipe,
                socialHash: p.socialHash,
                socials: p.socials,
                tickLower: tickLower,
                tickUpper: tickUpper,
                liquidity: liquidity,
                launchedAt: uint64(block.timestamp)
            })
        );
        tokenToLaunchIndex[tokenAddr] = idx + 1;

        emit TokenLaunchedV4(
            tokenAddr,
            p.quoteToken,
            poolId,
            msg.sender,
            p.name,
            p.symbol,
            p.totalSupply,
            p.baseFee,
            p.antiSnipe,
            p.socialHash,
            p.socials
        );
    }

    /// @notice Direct exact-input swap on any MERIDIAN V4 pool (supports native ETH currency0 = address(0) & ERC-20).
    function swapExactIn(
        PoolKey calldata key,
        bool zeroForOne,
        uint256 amountIn,
        uint256 minAmountOut
    ) external payable nonReentrant returns (uint256 amountOut) {
        if (amountIn == 0) revert InvalidParams();

        address tokenIn = zeroForOne
            ? Currency.unwrap(key.currency0)
            : Currency.unwrap(key.currency1);

        if (tokenIn == address(0)) {
            if (msg.value != amountIn) revert InvalidParams();
        } else {
            if (msg.value != 0) revert InvalidParams();
            IERC20(tokenIn).safeTransferFrom(msg.sender, address(this), amountIn);
        }

        bytes memory res = poolManager.unlock(
            abi.encode(CallbackAction.SWAP_EXACT_IN, key, zeroForOne, amountIn, msg.sender)
        );
        amountOut = abi.decode(res, (uint256));
        if (amountOut < minAmountOut) revert SlippageExceeded();
    }

    /// @inheritdoc IUnlockCallback
    function unlockCallback(bytes calldata data) external override returns (bytes memory) {
        if (msg.sender != address(poolManager)) revert OnlyPoolManager();

        CallbackAction action = abi.decode(data, (CallbackAction));

        if (action == CallbackAction.MINT_SINGLE_SIDED_LP) {
            (, PoolKey memory key, int24 tickLower, int24 tickUpper, uint128 liquidity) = abi
                .decode(data, (CallbackAction, PoolKey, int24, int24, uint128));

            (BalanceDelta delta, ) = poolManager.modifyLiquidity(
                key,
                ModifyLiquidityParams({
                    tickLower: tickLower,
                    tickUpper: tickUpper,
                    liquidityDelta: int256(uint256(liquidity)),
                    salt: bytes32(0)
                }),
                ""
            );

            _settleIfOwed(key.currency0, delta.amount0());
            _settleIfOwed(key.currency1, delta.amount1());
            return "";
        }

        if (action == CallbackAction.SWAP_EXACT_IN) {
            (, PoolKey memory key, bool zeroForOne, uint256 amountIn, address recipient) = abi
                .decode(data, (CallbackAction, PoolKey, bool, uint256, address));

            BalanceDelta delta = poolManager.swap(
                key,
                SwapParams({
                    zeroForOne: zeroForOne,
                    amountSpecified: -int256(amountIn), // negative = exact input in Uniswap V4
                    sqrtPriceLimitX96: zeroForOne
                        ? MIN_SQRT_PRICE_PLUS_ONE
                        : MAX_SQRT_PRICE_MINUS_ONE
                }),
                ""
            );

            int128 d0 = delta.amount0();
            int128 d1 = delta.amount1();

            _settleIfOwed(key.currency0, d0);
            _settleIfOwed(key.currency1, d1);

            uint256 outAmt = 0;
            if (d0 > 0) {
                uint256 u0 = uint256(int256(d0));
                poolManager.take(key.currency0, recipient, u0);
                outAmt = u0;
            }
            if (d1 > 0) {
                uint256 u1 = uint256(int256(d1));
                poolManager.take(key.currency1, recipient, u1);
                outAmt = u1;
            }

            emit SwappedV4(key.toId(), recipient, zeroForOne, d0, d1);
            return abi.encode(outAmt);
        }

        revert InvalidParams();
    }

    function _settleIfOwed(Currency currency, int128 deltaAmt) internal {
        if (deltaAmt >= 0) return;
        uint256 owed = uint256(int256(-deltaAmt));
        address token = Currency.unwrap(currency);
        if (token == address(0)) {
            poolManager.settle{ value: owed }();
        } else {
            poolManager.sync(currency);
            IERC20(token).safeTransfer(address(poolManager), owed);
            poolManager.settle();
        }
    }

    function totalLaunches() external view returns (uint256) {
        return launches.length;
    }

    receive() external payable {}
}
