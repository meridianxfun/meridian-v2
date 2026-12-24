// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {
    Currency,
    PoolId,
    PoolIdLibrary,
    PoolKey,
    ModifyLiquidityParams,
    SwapParams,
    BalanceDelta,
    BeforeSwapDelta,
    IPoolManager,
    IHooks
} from "../interfaces/IUniswapV4.sol";

/// @notice Minimal mock Uniswap V4 PoolManager for unit-testing MeridianV4Hook & MeridianV4Factory
contract MockV4PoolManager is IPoolManager {
    using PoolIdLibrary for PoolKey;

    mapping(PoolId => uint160) public initializedSqrtPrice;

    function initialize(PoolKey memory key, uint160 sqrtPriceX96) external returns (int24 tick) {
        PoolId id = key.toId();
        initializedSqrtPrice[id] = sqrtPriceX96;
        return 0;
    }

    function unlock(bytes calldata) external pure returns (bytes memory) {
        return "";
    }

    function modifyLiquidity(
        PoolKey memory,
        ModifyLiquidityParams memory,
        bytes calldata
    ) external pure returns (BalanceDelta, BalanceDelta) {
        return (BalanceDelta.wrap(0), BalanceDelta.wrap(0));
    }

    function swap(
        PoolKey memory,
        SwapParams memory,
        bytes calldata
    ) external pure returns (BalanceDelta) {
        return BalanceDelta.wrap(0);
    }

    function sync(Currency) external {}

    function settle() external payable returns (uint256 paid) {
        return msg.value;
    }

    function take(Currency, address, uint256) external {}

    function simulateBeforeSwap(
        PoolKey calldata key,
        SwapParams calldata params
    ) external returns (bytes4 selector, BeforeSwapDelta delta, uint24 feeWithFlag) {
        return IHooks(key.hooks).beforeSwap(msg.sender, key, params, "");
    }

    function simulateAfterSwap(
        PoolKey calldata key,
        SwapParams calldata params
    ) external returns (bytes4 selector, int128 hookDelta) {
        return IHooks(key.hooks).afterSwap(msg.sender, key, params, BalanceDelta.wrap(0), "");
    }
}
