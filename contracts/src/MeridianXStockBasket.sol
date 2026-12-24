// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import { IERC20 } from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import { SafeERC20 } from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import { ReentrancyGuard } from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

interface IWETH {
    function deposit() external payable;
}

interface ISwapRouter02 {
    struct ExactInputParams {
        bytes path;
        address recipient;
        uint256 amountIn;
        uint256 amountOutMinimum;
    }

    function exactInput(ExactInputParams calldata params) external payable returns (uint256 amountOut);
}

/// @title MeridianXStockBasket
/// @notice Atomic 1-transaction xStock Basket purchaser on Ink Mainnet (57073).
///         Splits a single ETH or ERC-20 input across curated equity xStock baskets
///         (e.g., AI xStock Basket: wNVDAx + wANTx + wPLTRx, Index Core: wSPYx + wQQQx)
///         and delivers all constituent xStocks directly to the buyer in one tx.
contract MeridianXStockBasket is ReentrancyGuard {
    using SafeERC20 for IERC20;

    address public constant WETH = 0x4200000000000000000000000000000000000006;
    ISwapRouter02 public immutable swapRouter;

    struct BasketLeg {
        bytes path;              // Encoded swap path starting with WETH (or tokenIn)
        uint16 weightBps;        // Allocation in basis points (sum of all legs must equal 10_000)
        uint256 minAmountOut;    // Per-leg slippage guard
    }

    event BasketPurchased(
        address indexed buyer,
        address indexed recipient,
        address indexed tokenIn,
        uint256 totalAmountIn,
        uint256 legCount,
        string basketId
    );

    error InvalidLegs();
    error InvalidWeights();
    error ZeroAmount();

    constructor(address _swapRouter) {
        if (_swapRouter == address(0)) revert InvalidLegs();
        swapRouter = ISwapRouter02(_swapRouter);
    }

    /// @notice Purchase a curated xStock Basket with Native ETH in 1 atomic transaction.
    function buyBasketWithETH(
        BasketLeg[] calldata legs,
        address recipient,
        string calldata basketId
    ) external payable nonReentrant returns (uint256[] memory amountsOut) {
        if (msg.value == 0) revert ZeroAmount();
        if (legs.length == 0 || legs.length > 10) revert InvalidLegs();
        address to = recipient == address(0) ? msg.sender : recipient;

        IWETH(WETH).deposit{ value: msg.value }();
        IERC20(WETH).forceApprove(address(swapRouter), msg.value);

        amountsOut = _executeLegs(WETH, msg.value, legs, to);
        emit BasketPurchased(msg.sender, to, address(0), msg.value, legs.length, basketId);
    }

    /// @notice Purchase a curated xStock Basket with an ERC-20 (e.g., USDC) in 1 atomic transaction.
    function buyBasketWithERC20(
        address tokenIn,
        uint256 totalAmountIn,
        BasketLeg[] calldata legs,
        address recipient,
        string calldata basketId
    ) external nonReentrant returns (uint256[] memory amountsOut) {
        if (totalAmountIn == 0) revert ZeroAmount();
        if (tokenIn == address(0) || legs.length == 0 || legs.length > 10) revert InvalidLegs();
        address to = recipient == address(0) ? msg.sender : recipient;

        IERC20(tokenIn).safeTransferFrom(msg.sender, address(this), totalAmountIn);
        IERC20(tokenIn).forceApprove(address(swapRouter), totalAmountIn);

        amountsOut = _executeLegs(tokenIn, totalAmountIn, legs, to);
        emit BasketPurchased(msg.sender, to, tokenIn, totalAmountIn, legs.length, basketId);
    }

    function _executeLegs(
        address,
        uint256 totalAmountIn,
        BasketLeg[] calldata legs,
        address recipient
    ) internal returns (uint256[] memory amountsOut) {
        uint256 totalBps = 0;
        for (uint256 i = 0; i < legs.length; i++) {
            if (legs[i].weightBps == 0 || legs[i].path.length < 43) revert InvalidLegs();
            totalBps += legs[i].weightBps;
        }
        if (totalBps != 10_000) revert InvalidWeights();

        amountsOut = new uint256[](legs.length);
        uint256 spent = 0;

        for (uint256 i = 0; i < legs.length; i++) {
            uint256 legIn = (i == legs.length - 1)
                ? (totalAmountIn - spent)
                : (totalAmountIn * legs[i].weightBps) / 10_000;
            spent += legIn;

            amountsOut[i] = swapRouter.exactInput(
                ISwapRouter02.ExactInputParams({
                    path: legs[i].path,
                    recipient: recipient,
                    amountIn: legIn,
                    amountOutMinimum: legs[i].minAmountOut
                })
            );
        }
    }

    receive() external payable {}
}
