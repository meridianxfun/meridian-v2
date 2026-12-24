// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "@openzeppelin/contracts/access/Ownable.sol";

interface IWETH9 {
    function deposit() external payable;
    function withdraw(uint256 wad) external;
}

interface ISwapRouter02Single {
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

interface IMeridianStakingDistributor {
    function totalStaked() external view returns (uint256);
    function distributeRewards(uint256 amount) external;
    function distributeMrdnRewards(uint256 amount) external;
}

/// @title MeridianBuybackEngine
/// @notice Autonomous, permissionless on-chain Buyback, Staker Yield Streaming & Permanent Burn Engine
///         for $MRDN on Ink Mainnet (Chain ID 57073).
///         Any keeper or user can call executeBuyback() once accumulated ETH/WETH >= minTriggerWei,
///         earning an automatic 1% keeper bounty with zero manual sweeps required.
contract MeridianBuybackEngine is ReentrancyGuard, Ownable {
    using SafeERC20 for IERC20;

    address public constant DEAD_SINK = 0x000000000000000000000000000000000000dEaD;
    uint256 public constant BPS_DENOM = 10_000;

    IERC20 public immutable weth;
    IERC20 public immutable mrdn;
    ISwapRouter02Single public immutable swapRouter;
    IMeridianStakingDistributor public immutable staking;

    /// @notice Pool fee tier used for WETH -> $MRDN market buyback (default 10000 = 1%)
    uint24 public poolFee = 10_000;

    /// @notice Split configuration (basis points, sum of wethStakerBps + buybackBps == 10_000 after keeper bounty)
    uint16 public keeperBountyBps = 100;      // 1% to permissionless caller / keeper
    uint16 public wethStakerShareBps = 2000;  // 20% of net WETH streamed directly as WETH yield to stakers
    uint16 public mrdnBurnShareBps = 5000;    // 50% of bought $MRDN permanently burned to 0x...dEaD (rest 50% to stakers)
    uint256 public minTriggerWei = 0.0005 ether;

    // ─── Cumulative On-Chain Telemetry ───────────────────────────────────
    uint256 public totalEthProcessed;
    uint256 public totalWethToStakers;
    uint256 public totalMrdnBought;
    uint256 public totalMrdnBurned;
    uint256 public totalMrdnToStakers;
    uint256 public totalKeeperBountyPaid;
    uint256 public executionCount;
    uint256 public lastExecutedAt;

    event FeesReceived(address indexed from, uint256 ethAmount);
    event AutonomousBuybackExecuted(
        address indexed caller,
        uint256 totalWethIn,
        uint256 keeperBounty,
        uint256 wethStreamedToStakers,
        uint256 mrdnBought,
        uint256 mrdnBurned,
        uint256 mrdnStreamedToStakers,
        uint256 timestamp
    );
    event EngineConfigUpdated(
        uint24 poolFee,
        uint16 keeperBountyBps,
        uint16 wethStakerShareBps,
        uint16 mrdnBurnShareBps,
        uint256 minTriggerWei
    );

    error BelowMinTrigger(uint256 available, uint256 required);
    error InvalidConfig();
    error ZeroAddress();

    constructor(
        address weth_,
        address mrdn_,
        address swapRouter_,
        address staking_,
        address initialOwner_
    ) Ownable(initialOwner_) {
        if (
            weth_ == address(0) ||
            mrdn_ == address(0) ||
            swapRouter_ == address(0) ||
            staking_ == address(0)
        ) revert ZeroAddress();

        weth = IERC20(weth_);
        mrdn = IERC20(mrdn_);
        swapRouter = ISwapRouter02Single(swapRouter_);
        staking = IMeridianStakingDistributor(staking_);
    }

    receive() external payable {
        emit FeesReceived(msg.sender, msg.value);
    }

    function depositFees() external payable {
        emit FeesReceived(msg.sender, msg.value);
    }

    /// @notice Total pending ETH + WETH waiting in the engine for the next autonomous cycle
    function pendingBalance() public view returns (uint256) {
        return address(this).balance + weth.balanceOf(address(this));
    }

    /// @notice Whether anyone can permissionlessly execute a buyback & burn right now
    function canExecute() external view returns (bool) {
        return pendingBalance() >= minTriggerWei;
    }

    /// @notice Permissionless autonomous execution:
    ///         1) Wraps all native ETH into WETH
    ///         2) Pays 1% keeper bounty to msg.sender
    ///         3) Streams 20% WETH directly to $MRDN stakers via MeridianStaking.distributeRewards
    ///         4) Market-buys $MRDN with remaining 80% WETH
    ///         5) Permanently burns 50% of bought $MRDN to 0x...dEaD & streams 50% to stakers
    function executeBuyback(uint256 minMrdnOut)
        external
        nonReentrant
        returns (
            uint256 mrdnBought,
            uint256 mrdnBurned,
            uint256 mrdnToStakers,
            uint256 wethToStakers
        )
    {
        uint256 nativeBal = address(this).balance;
        if (nativeBal > 0) {
            IWETH9(address(weth)).deposit{value: nativeBal}();
        }

        uint256 totalWeth = weth.balanceOf(address(this));
        if (totalWeth < minTriggerWei) {
            revert BelowMinTrigger(totalWeth, minTriggerWei);
        }

        // 1) Pay keeper bounty in WETH to msg.sender
        uint256 keeperBounty = (totalWeth * keeperBountyBps) / BPS_DENOM;
        if (keeperBounty > 0) {
            weth.safeTransfer(msg.sender, keeperBounty);
            totalKeeperBountyPaid += keeperBounty;
        }

        uint256 netWeth = totalWeth - keeperBounty;
        bool hasStakers = staking.totalStaked() > 0;

        // 2) Stream WETH yield directly to $MRDN stakers (if stakers exist)
        if (hasStakers && wethStakerShareBps > 0) {
            wethToStakers = (netWeth * wethStakerShareBps) / BPS_DENOM;
            if (wethToStakers > 0) {
                weth.forceApprove(address(staking), wethToStakers);
                staking.distributeRewards(wethToStakers);
                totalWethToStakers += wethToStakers;
            }
        }

        // 3) Market-buy $MRDN with remaining WETH
        uint256 wethForBuyback = netWeth - wethToStakers;
        if (wethForBuyback > 0) {
            weth.forceApprove(address(swapRouter), wethForBuyback);
            mrdnBought = swapRouter.exactInputSingle(
                ISwapRouter02Single.ExactInputSingleParams({
                    tokenIn: address(weth),
                    tokenOut: address(mrdn),
                    fee: poolFee,
                    recipient: address(this),
                    amountIn: wethForBuyback,
                    amountOutMinimum: minMrdnOut,
                    sqrtPriceLimitX96: 0
                })
            );
            totalMrdnBought += mrdnBought;
        }

        // 4) Split bought $MRDN: 50% permanent burn to 0x...dEaD + 50% streamed to stakers
        if (mrdnBought > 0) {
            if (hasStakers && mrdnBurnShareBps < BPS_DENOM) {
                mrdnBurned = (mrdnBought * mrdnBurnShareBps) / BPS_DENOM;
                mrdnToStakers = mrdnBought - mrdnBurned;
            } else {
                mrdnBurned = mrdnBought;
                mrdnToStakers = 0;
            }

            if (mrdnBurned > 0) {
                mrdn.safeTransfer(DEAD_SINK, mrdnBurned);
                totalMrdnBurned += mrdnBurned;
            }

            if (mrdnToStakers > 0) {
                mrdn.forceApprove(address(staking), mrdnToStakers);
                staking.distributeMrdnRewards(mrdnToStakers);
                totalMrdnToStakers += mrdnToStakers;
            }
        }

        totalEthProcessed += totalWeth;
        executionCount += 1;
        lastExecutedAt = block.timestamp;

        emit AutonomousBuybackExecuted(
            msg.sender,
            totalWeth,
            keeperBounty,
            wethToStakers,
            mrdnBought,
            mrdnBurned,
            mrdnToStakers,
            block.timestamp
        );
    }

    function updateConfig(
        uint24 poolFee_,
        uint16 keeperBountyBps_,
        uint16 wethStakerShareBps_,
        uint16 mrdnBurnShareBps_,
        uint256 minTriggerWei_
    ) external onlyOwner {
        if (
            keeperBountyBps_ > 500 ||
            wethStakerShareBps_ > 5000 ||
            mrdnBurnShareBps_ > BPS_DENOM ||
            minTriggerWei_ == 0
        ) revert InvalidConfig();

        poolFee = poolFee_;
        keeperBountyBps = keeperBountyBps_;
        wethStakerShareBps = wethStakerShareBps_;
        mrdnBurnShareBps = mrdnBurnShareBps_;
        minTriggerWei = minTriggerWei_;

        emit EngineConfigUpdated(
            poolFee_,
            keeperBountyBps_,
            wethStakerShareBps_,
            mrdnBurnShareBps_,
            minTriggerWei_
        );
    }
}
