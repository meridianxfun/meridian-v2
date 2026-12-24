// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "@openzeppelin/contracts/access/Ownable.sol";

/// @title MeridianStaking
/// @notice Zero lock-in $MRDN staking with DUAL rewards (WETH + $MRDN).
///         Supports BOTH instant pro-rata distribution and linear streaming
///         for each reward token, plus owner withdrawal of un-distributed
///         reward reserves (strictly protecting all staked $MRDN principal
///         and all already-earned staker rewards).
contract MeridianStaking is ReentrancyGuard, Ownable {
    using SafeERC20 for IERC20;

    uint256 public constant PRECISION = 1e24;

    IERC20 public immutable stakingToken; // $MRDN (also dual reward token)
    IERC20 public immutable rewardToken;  // WETH

    uint256 public totalStaked;
    uint256 public stakerCount;

    // ─── WETH Reward Accounting ──────────────────────────────────────────
    uint256 public totalRewardsDistributed;
    uint256 public totalRewardsClaimed;
    uint256 public accRewardPerShare;
    uint256 public rewardRate;
    uint256 public periodFinish;
    uint256 public lastUpdateTime;

    // ─── $MRDN Reward Accounting ─────────────────────────────────────────
    uint256 public totalMrdnRewardsDistributed;
    uint256 public totalMrdnRewardsClaimed;
    uint256 public accMrdnRewardPerShare;
    uint256 public mrdnRewardRate;
    uint256 public mrdnPeriodFinish;
    uint256 public mrdnLastUpdateTime;

    // ─── Per-User State ──────────────────────────────────────────────────
    mapping(address => uint256) public stakedBalance;

    mapping(address => uint256) public rewardDebt;
    mapping(address => uint256) public pendingStored;

    mapping(address => uint256) public mrdnRewardDebt;
    mapping(address => uint256) public mrdnPendingStored;

    // ─── Events ──────────────────────────────────────────────────────────
    event Staked(address indexed user, uint256 amount);
    event Unstaked(address indexed user, uint256 amount);
    event RewardsClaimed(address indexed user, uint256 wethAmount, uint256 mrdnAmount);

    event RewardsDistributed(address indexed caller, uint256 amount);
    event RewardStreamFunded(address indexed caller, uint256 amount, uint256 duration, uint256 rewardRate);
    event UndistributedWithdrawn(address indexed to, uint256 amount);

    event MrdnRewardsDistributed(address indexed caller, uint256 amount);
    event MrdnRewardStreamFunded(address indexed caller, uint256 amount, uint256 duration, uint256 rewardRate);
    event UndistributedMrdnWithdrawn(address indexed to, uint256 amount);

    constructor(
        address stakingToken_,
        address rewardToken_,
        address initialOwner_
    ) Ownable(initialOwner_) {
        require(stakingToken_ != address(0) && rewardToken_ != address(0), "Zero address");
        stakingToken = IERC20(stakingToken_);
        rewardToken = IERC20(rewardToken_);
        lastUpdateTime = block.timestamp;
        mrdnLastUpdateTime = block.timestamp;
    }

    // ─── View Helpers ────────────────────────────────────────────────────

    function lastTimeRewardApplicable() public view returns (uint256) {
        return block.timestamp < periodFinish ? block.timestamp : periodFinish;
    }

    function lastTimeMrdnRewardApplicable() public view returns (uint256) {
        return block.timestamp < mrdnPeriodFinish ? block.timestamp : mrdnPeriodFinish;
    }

    function _currentAccRewardPerShare() internal view returns (uint256) {
        if (totalStaked == 0 || rewardRate == 0) return accRewardPerShare;
        uint256 applicable = lastTimeRewardApplicable();
        if (applicable <= lastUpdateTime) return accRewardPerShare;
        uint256 streamed = (applicable - lastUpdateTime) * rewardRate;
        return accRewardPerShare + (streamed * PRECISION) / totalStaked;
    }

    function _currentAccMrdnRewardPerShare() internal view returns (uint256) {
        if (totalStaked == 0 || mrdnRewardRate == 0) return accMrdnRewardPerShare;
        uint256 applicable = lastTimeMrdnRewardApplicable();
        if (applicable <= mrdnLastUpdateTime) return accMrdnRewardPerShare;
        uint256 streamed = (applicable - mrdnLastUpdateTime) * mrdnRewardRate;
        return accMrdnRewardPerShare + (streamed * PRECISION) / totalStaked;
    }

    function _updateStreams() internal {
        uint256 applicableWeth = lastTimeRewardApplicable();
        if (applicableWeth > lastUpdateTime && rewardRate > 0) {
            if (totalStaked > 0) {
                uint256 streamed = (applicableWeth - lastUpdateTime) * rewardRate;
                accRewardPerShare += (streamed * PRECISION) / totalStaked;
                totalRewardsDistributed += streamed;
            }
        }
        lastUpdateTime = applicableWeth;

        uint256 applicableMrdn = lastTimeMrdnRewardApplicable();
        if (applicableMrdn > mrdnLastUpdateTime && mrdnRewardRate > 0) {
            if (totalStaked > 0) {
                uint256 streamed = (applicableMrdn - mrdnLastUpdateTime) * mrdnRewardRate;
                accMrdnRewardPerShare += (streamed * PRECISION) / totalStaked;
                totalMrdnRewardsDistributed += streamed;
            }
        }
        mrdnLastUpdateTime = applicableMrdn;
    }

    function pendingRewards(address user) public view returns (uint256) {
        uint256 bal = stakedBalance[user];
        uint256 currentAcc = _currentAccRewardPerShare();
        uint256 accrued = (bal * currentAcc) / PRECISION;
        uint256 newlyEarned = accrued > rewardDebt[user] ? accrued - rewardDebt[user] : 0;
        return pendingStored[user] + newlyEarned;
    }

    function pendingMrdnRewards(address user) public view returns (uint256) {
        uint256 bal = stakedBalance[user];
        uint256 currentAcc = _currentAccMrdnRewardPerShare();
        uint256 accrued = (bal * currentAcc) / PRECISION;
        uint256 newlyEarned = accrued > mrdnRewardDebt[user] ? accrued - mrdnRewardDebt[user] : 0;
        return mrdnPendingStored[user] + newlyEarned;
    }

    /// @notice Un-distributed WETH reserve withdrawable by owner.
    function undistributedRewards() public view returns (uint256) {
        uint256 bal = rewardToken.balanceOf(address(this));
        uint256 streamedPending = 0;
        if (totalStaked > 0 && rewardRate > 0) {
            uint256 applicable = lastTimeRewardApplicable();
            if (applicable > lastUpdateTime) {
                streamedPending = (applicable - lastUpdateTime) * rewardRate;
            }
        }
        uint256 owedToStakers = (totalRewardsDistributed + streamedPending) - totalRewardsClaimed;
        return bal > owedToStakers ? bal - owedToStakers : 0;
    }

    /// @notice Un-distributed $MRDN reward reserve withdrawable by owner.
    ///         Excludes all `totalStaked` principal and all already-earned staker $MRDN rewards.
    function undistributedMrdnRewards() public view returns (uint256) {
        uint256 totalBal = stakingToken.balanceOf(address(this));
        uint256 rewardBal = totalBal > totalStaked ? totalBal - totalStaked : 0;
        uint256 streamedPending = 0;
        if (totalStaked > 0 && mrdnRewardRate > 0) {
            uint256 applicable = lastTimeMrdnRewardApplicable();
            if (applicable > mrdnLastUpdateTime) {
                streamedPending = (applicable - mrdnLastUpdateTime) * mrdnRewardRate;
            }
        }
        uint256 owedToStakers = (totalMrdnRewardsDistributed + streamedPending) - totalMrdnRewardsClaimed;
        return rewardBal > owedToStakers ? rewardBal - owedToStakers : 0;
    }

    function _harvestToPending(address user) internal {
        _updateStreams();
        uint256 bal = stakedBalance[user];
        if (bal > 0) {
            uint256 accruedWeth = (bal * accRewardPerShare) / PRECISION;
            if (accruedWeth > rewardDebt[user]) {
                pendingStored[user] += accruedWeth - rewardDebt[user];
            }
            uint256 accruedMrdn = (bal * accMrdnRewardPerShare) / PRECISION;
            if (accruedMrdn > mrdnRewardDebt[user]) {
                mrdnPendingStored[user] += accruedMrdn - mrdnRewardDebt[user];
            }
        }
    }

    // ─── Staker Actions ──────────────────────────────────────────────────

    function stake(uint256 amount) external nonReentrant {
        require(amount > 0, "Zero amount");
        _harvestToPending(msg.sender);

        uint256 prev = stakedBalance[msg.sender];
        stakingToken.safeTransferFrom(msg.sender, address(this), amount);

        uint256 next = prev + amount;
        stakedBalance[msg.sender] = next;
        totalStaked += amount;
        if (prev == 0) {
            stakerCount += 1;
        }
        rewardDebt[msg.sender] = (next * accRewardPerShare) / PRECISION;
        mrdnRewardDebt[msg.sender] = (next * accMrdnRewardPerShare) / PRECISION;

        emit Staked(msg.sender, amount);
    }

    function unstake(uint256 amount) external nonReentrant {
        require(amount > 0, "Zero amount");
        uint256 prev = stakedBalance[msg.sender];
        require(prev >= amount, "Insufficient stake");

        _harvestToPending(msg.sender);

        uint256 next = prev - amount;
        stakedBalance[msg.sender] = next;
        totalStaked -= amount;
        if (next == 0) {
            stakerCount -= 1;
        }
        rewardDebt[msg.sender] = (next * accRewardPerShare) / PRECISION;
        mrdnRewardDebt[msg.sender] = (next * accMrdnRewardPerShare) / PRECISION;

        stakingToken.safeTransfer(msg.sender, amount);
        emit Unstaked(msg.sender, amount);
    }

    /// @notice Claim all pending WETH and $MRDN rewards in a single tx.
    function claim() public nonReentrant returns (uint256 wethPaid, uint256 mrdnPaid) {
        _harvestToPending(msg.sender);
        wethPaid = pendingStored[msg.sender];
        mrdnPaid = mrdnPendingStored[msg.sender];
        require(wethPaid > 0 || mrdnPaid > 0, "No rewards");

        pendingStored[msg.sender] = 0;
        mrdnPendingStored[msg.sender] = 0;
        rewardDebt[msg.sender] = (stakedBalance[msg.sender] * accRewardPerShare) / PRECISION;
        mrdnRewardDebt[msg.sender] = (stakedBalance[msg.sender] * accMrdnRewardPerShare) / PRECISION;

        if (wethPaid > 0) {
            totalRewardsClaimed += wethPaid;
            rewardToken.safeTransfer(msg.sender, wethPaid);
        }
        if (mrdnPaid > 0) {
            totalMrdnRewardsClaimed += mrdnPaid;
            stakingToken.safeTransfer(msg.sender, mrdnPaid);
        }

        emit RewardsClaimed(msg.sender, wethPaid, mrdnPaid);
    }

    function exit() external nonReentrant {
        _harvestToPending(msg.sender);
        uint256 bal = stakedBalance[msg.sender];
        uint256 wethPaid = pendingStored[msg.sender];
        uint256 mrdnPaid = mrdnPendingStored[msg.sender];
        require(bal > 0 || wethPaid > 0 || mrdnPaid > 0, "Nothing to exit");

        if (bal > 0) {
            stakedBalance[msg.sender] = 0;
            totalStaked -= bal;
            stakerCount -= 1;
        }
        pendingStored[msg.sender] = 0;
        mrdnPendingStored[msg.sender] = 0;
        rewardDebt[msg.sender] = 0;
        mrdnRewardDebt[msg.sender] = 0;

        if (bal > 0) {
            emit Unstaked(msg.sender, bal);
        }
        if (wethPaid > 0) {
            totalRewardsClaimed += wethPaid;
            rewardToken.safeTransfer(msg.sender, wethPaid);
        }
        if (mrdnPaid > 0) {
            totalMrdnRewardsClaimed += mrdnPaid;
        }
        uint256 totalMrdnOut = bal + mrdnPaid;
        if (totalMrdnOut > 0) {
            stakingToken.safeTransfer(msg.sender, totalMrdnOut);
        }
        if (wethPaid > 0 || mrdnPaid > 0) {
            emit RewardsClaimed(msg.sender, wethPaid, mrdnPaid);
        }
    }

    // ─── WETH Reward Funding & Owner Withdrawal ──────────────────────────

    function distributeRewards(uint256 amount) external nonReentrant {
        require(amount > 0, "Zero amount");
        _updateStreams();
        require(totalStaked > 0, "No stakers yet");

        rewardToken.safeTransferFrom(msg.sender, address(this), amount);
        accRewardPerShare += (amount * PRECISION) / totalStaked;
        totalRewardsDistributed += amount;

        emit RewardsDistributed(msg.sender, amount);
    }

    function fundRewardStream(uint256 amount, uint256 duration) external onlyOwner nonReentrant {
        require(amount > 0 && duration >= 60, "Invalid stream params");
        _updateStreams();

        rewardToken.safeTransferFrom(msg.sender, address(this), amount);

        uint256 leftover = 0;
        if (block.timestamp < periodFinish) {
            leftover = (periodFinish - block.timestamp) * rewardRate;
        }
        uint256 totalStream = amount + leftover;
        rewardRate = totalStream / duration;
        require(rewardRate > 0, "Rate too small");

        lastUpdateTime = block.timestamp;
        periodFinish = block.timestamp + duration;

        emit RewardStreamFunded(msg.sender, amount, duration, rewardRate);
    }

    function withdrawUndistributedRewards(address to, uint256 amount) external onlyOwner nonReentrant {
        require(to != address(0), "Zero recipient");
        _updateStreams();

        if (block.timestamp < periodFinish) {
            periodFinish = block.timestamp;
            rewardRate = 0;
        }

        uint256 available = undistributedRewards();
        uint256 toSend = amount == 0 ? available : amount;
        require(toSend > 0 && toSend <= available, "Exceeds undistributed");

        rewardToken.safeTransfer(to, toSend);
        emit UndistributedWithdrawn(to, toSend);
    }

    // ─── $MRDN Reward Funding & Owner Withdrawal ─────────────────────────

    function distributeMrdnRewards(uint256 amount) external nonReentrant {
        require(amount > 0, "Zero amount");
        _updateStreams();
        require(totalStaked > 0, "No stakers yet");

        stakingToken.safeTransferFrom(msg.sender, address(this), amount);
        accMrdnRewardPerShare += (amount * PRECISION) / totalStaked;
        totalMrdnRewardsDistributed += amount;

        emit MrdnRewardsDistributed(msg.sender, amount);
    }

    function fundMrdnRewardStream(uint256 amount, uint256 duration) external onlyOwner nonReentrant {
        require(amount > 0 && duration >= 60, "Invalid stream params");
        _updateStreams();

        stakingToken.safeTransferFrom(msg.sender, address(this), amount);

        uint256 leftover = 0;
        if (block.timestamp < mrdnPeriodFinish) {
            leftover = (mrdnPeriodFinish - block.timestamp) * mrdnRewardRate;
        }
        uint256 totalStream = amount + leftover;
        mrdnRewardRate = totalStream / duration;
        require(mrdnRewardRate > 0, "Rate too small");

        mrdnLastUpdateTime = block.timestamp;
        mrdnPeriodFinish = block.timestamp + duration;

        emit MrdnRewardStreamFunded(msg.sender, amount, duration, mrdnRewardRate);
    }

    function withdrawUndistributedMrdnRewards(address to, uint256 amount) external onlyOwner nonReentrant {
        require(to != address(0), "Zero recipient");
        _updateStreams();

        if (block.timestamp < mrdnPeriodFinish) {
            mrdnPeriodFinish = block.timestamp;
            mrdnRewardRate = 0;
        }

        uint256 available = undistributedMrdnRewards();
        uint256 toSend = amount == 0 ? available : amount;
        require(toSend > 0 && toSend <= available, "Exceeds undistributed");

        stakingToken.safeTransfer(to, toSend);
        emit UndistributedMrdnWithdrawn(to, toSend);
    }
}
