// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {
    Currency,
    PoolId,
    PoolIdLibrary,
    PoolKey,
    SwapParams,
    BalanceDelta,
    BeforeSwapDelta,
    IHooks
} from "./interfaces/IUniswapV4.sol";

interface IERC20Minimal {
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
}

/// @title MeridianV4Hook
/// @notice Uniswap V4 Hook for MERIDIAN on Ink Mainnet:
/// - Dynamic Anti-Snipe Fee Decay (25% -> base fee over launch window via V4 OVERRIDE_FEE_FLAG)
/// - Immutable 60/40 Creator / Protocol Fee Split Metadata
/// - 72-Hour On-Chain Social Claims Escrow (X, Kick, Twitch, GitHub) with fallback to holders/burn
contract MeridianV4Hook is IHooks {
    using PoolIdLibrary for PoolKey;

    /// @notice Official Uniswap V4 dynamic fee flags
    uint24 public constant DYNAMIC_FEE_FLAG = 0x800000;
    uint24 public constant OVERRIDE_FEE_FLAG = 0x400000;

    /// @notice Anti-snipe ceiling: 25% in hundredths of a bip (250_000 / 1_000_000)
    uint24 public constant ANTI_SNIPE_MAX_FEE = 250_000;
    uint64 public constant DEFAULT_ANTI_SNIPE_DURATION = 60; // 60 seconds (~60 Ink blocks)
    uint64 public constant SOCIAL_CLAIM_WINDOW = 72 hours;

    /// @notice 60% creator / 40% protocol split (in bps)
    uint16 public constant CREATOR_SHARE_BPS = 6_000;
    uint16 public constant PROTOCOL_SHARE_BPS = 4_000;

    address public immutable poolManager;
    address public immutable protocolTreasury;
    address public immutable holdersFallbackSink;
    address public owner;
    address public factory;
    address public socialVerifier;

    struct PoolConfig {
        bool initialized;
        uint24 baseFee; // hundredths of a bip (e.g. 10_000 = 1%, 30_000 = 3%)
        bool antiSnipe;
        uint64 launchTime;
        uint64 antiSnipeDuration;
        address creatorRecipient; // 0x0 if routed to social escrow until claimed
        bytes32 socialHash; // keccak256("x:handle" | "kick:handle" | "twitch:handle" | "github:handle")
        uint64 socialDeadline;
        bool socialClaimed;
        bool socialExpiredSwept;
    }

    mapping(PoolId => PoolConfig) public poolConfigs;
    /// @notice Escrow balance per poolId per quote token (for social claims)
    mapping(PoolId => mapping(address => uint256)) public socialEscrowBalances;
    /// @notice Cumulative swap count observed per poolId
    mapping(PoolId => uint256) public poolSwapCount;

    event PoolRegistered(
        PoolId indexed poolId,
        uint24 baseFee,
        bool antiSnipe,
        address creatorRecipient,
        bytes32 socialHash,
        uint64 socialDeadline
    );
    event SocialFeeDeposited(PoolId indexed poolId, address indexed quoteToken, uint256 amount);
    event SocialRecipientClaimed(
        PoolId indexed poolId,
        bytes32 indexed socialHash,
        address indexed payoutWallet
    );
    event SocialFeesWithdrawn(
        PoolId indexed poolId,
        address indexed quoteToken,
        address indexed to,
        uint256 amount
    );
    event UnclaimedSocialFeesSwept(
        PoolId indexed poolId,
        address indexed quoteToken,
        address indexed sink,
        uint256 amount
    );
    event FactoryUpdated(address indexed newFactory);
    event SocialVerifierUpdated(address indexed newVerifier);

    error OnlyPoolManager();
    error OnlyOwner();
    error OnlyFactory();
    error OnlyVerifier();
    error AlreadyInitialized();
    error InvalidFee();
    error InvalidRecipient();
    error ClaimWindowExpired();
    error ClaimWindowActive();
    error AlreadyClaimed();
    error NothingToClaim();
    error TransferFailed();

    modifier onlyPoolManager() {
        if (msg.sender != poolManager) revert OnlyPoolManager();
        _;
    }

    modifier onlyOwner() {
        if (msg.sender != owner) revert OnlyOwner();
        _;
    }

    constructor(
        address _poolManager,
        address _protocolTreasury,
        address _holdersFallbackSink,
        address _socialVerifier,
        address _owner
    ) {
        if (
            _poolManager == address(0) ||
            _protocolTreasury == address(0) ||
            _holdersFallbackSink == address(0) ||
            _owner == address(0)
        ) {
            revert InvalidRecipient();
        }
        poolManager = _poolManager;
        protocolTreasury = _protocolTreasury;
        holdersFallbackSink = _holdersFallbackSink;
        socialVerifier = _socialVerifier;
        owner = _owner;
    }

    function setFactory(address _factory) external onlyOwner {
        if (_factory == address(0)) revert InvalidRecipient();
        factory = _factory;
        emit FactoryUpdated(_factory);
    }

    function setSocialVerifier(address _verifier) external onlyOwner {
        if (_verifier == address(0)) revert InvalidRecipient();
        socialVerifier = _verifier;
        emit SocialVerifierUpdated(_verifier);
    }

    /// @notice Called by MeridianV4Factory right when a V4 pool is launched
    function registerPool(
        PoolKey calldata key,
        uint24 baseFee,
        bool antiSnipe,
        address creatorRecipient,
        bytes32 socialHash
    ) external returns (PoolId poolId) {
        if (msg.sender != factory && msg.sender != owner) revert OnlyFactory();
        if (baseFee == 0 || baseFee > 100_000) revert InvalidFee(); // max 10%
        if (creatorRecipient == address(0) && socialHash == bytes32(0)) revert InvalidRecipient();

        poolId = key.toId();
        if (poolConfigs[poolId].initialized) revert AlreadyInitialized();

        uint64 deadline = socialHash != bytes32(0)
            ? uint64(block.timestamp) + SOCIAL_CLAIM_WINDOW
            : 0;

        poolConfigs[poolId] = PoolConfig({
            initialized: true,
            baseFee: baseFee,
            antiSnipe: antiSnipe,
            launchTime: uint64(block.timestamp),
            antiSnipeDuration: antiSnipe ? DEFAULT_ANTI_SNIPE_DURATION : 0,
            creatorRecipient: creatorRecipient,
            socialHash: socialHash,
            socialDeadline: deadline,
            socialClaimed: false,
            socialExpiredSwept: false
        });

        emit PoolRegistered(poolId, baseFee, antiSnipe, creatorRecipient, socialHash, deadline);
    }

    /// @notice Computes the live swap fee for a pool (in hundredths of a bip)
    function getCurrentFee(PoolId poolId) public view returns (uint24) {
        PoolConfig memory cfg = poolConfigs[poolId];
        if (!cfg.initialized) return 10_000; // default 1%

        if (!cfg.antiSnipe || cfg.antiSnipeDuration == 0) {
            return cfg.baseFee;
        }

        uint256 elapsed = block.timestamp > cfg.launchTime ? block.timestamp - cfg.launchTime : 0;
        if (elapsed >= cfg.antiSnipeDuration) {
            return cfg.baseFee;
        }

        uint256 maxFee = ANTI_SNIPE_MAX_FEE > cfg.baseFee ? ANTI_SNIPE_MAX_FEE : cfg.baseFee;
        uint256 remaining = cfg.antiSnipeDuration - elapsed;
        uint256 decaySpan = maxFee - cfg.baseFee;
        return uint24(cfg.baseFee + (decaySpan * remaining) / cfg.antiSnipeDuration);
    }

    /// @inheritdoc IHooks
    function beforeSwap(
        address,
        PoolKey calldata key,
        SwapParams calldata,
        bytes calldata
    ) external onlyPoolManager returns (bytes4, BeforeSwapDelta, uint24) {
        PoolId poolId = key.toId();
        uint24 liveFee = getCurrentFee(poolId);
        // Attach Uniswap V4 OVERRIDE_FEE_FLAG so PoolManager charges liveFee on this swap
        return (IHooks.beforeSwap.selector, BeforeSwapDelta.wrap(0), liveFee | OVERRIDE_FEE_FLAG);
    }

    /// @inheritdoc IHooks
    function afterSwap(
        address,
        PoolKey calldata key,
        SwapParams calldata,
        BalanceDelta,
        bytes calldata
    ) external onlyPoolManager returns (bytes4, int128) {
        PoolId poolId = key.toId();
        unchecked {
            poolSwapCount[poolId] += 1;
        }
        return (IHooks.afterSwap.selector, 0);
    }

    /// @notice Deposit accrued creator quote-token fees into social escrow for a pool
    function depositSocialFees(PoolId poolId, address quoteToken, uint256 amount) external {
        if (amount == 0) revert NothingToClaim();
        if (!poolConfigs[poolId].initialized) revert InvalidRecipient();
        bool ok = IERC20Minimal(quoteToken).transferFrom(msg.sender, address(this), amount);
        if (!ok) revert TransferFailed();
        socialEscrowBalances[poolId][quoteToken] += amount;
        emit SocialFeeDeposited(poolId, quoteToken, amount);
    }

    /// @notice Bind verified X / Kick / Twitch / GitHub creator's payout wallet within 72h
    function registerVerifiedSocialWallet(PoolId poolId, address payoutWallet) external {
        if (msg.sender != socialVerifier && msg.sender != owner) revert OnlyVerifier();
        if (payoutWallet == address(0)) revert InvalidRecipient();

        PoolConfig storage cfg = poolConfigs[poolId];
        if (!cfg.initialized || cfg.socialHash == bytes32(0)) revert InvalidRecipient();
        if (cfg.socialClaimed) revert AlreadyClaimed();
        if (block.timestamp > cfg.socialDeadline) revert ClaimWindowExpired();

        cfg.creatorRecipient = payoutWallet;
        cfg.socialClaimed = true;

        emit SocialRecipientClaimed(poolId, cfg.socialHash, payoutWallet);
    }

    /// @notice Withdraw escrowed creator fees once social handle wallet is verified
    function claimSocialFees(PoolId poolId, address quoteToken) external {
        PoolConfig memory cfg = poolConfigs[poolId];
        if (!cfg.socialClaimed || cfg.creatorRecipient == address(0)) revert InvalidRecipient();
        if (msg.sender != cfg.creatorRecipient) revert InvalidRecipient();

        uint256 amount = socialEscrowBalances[poolId][quoteToken];
        if (amount == 0) revert NothingToClaim();

        socialEscrowBalances[poolId][quoteToken] = 0;
        bool ok = IERC20Minimal(quoteToken).transfer(cfg.creatorRecipient, amount);
        if (!ok) revert TransferFailed();

        emit SocialFeesWithdrawn(poolId, quoteToken, cfg.creatorRecipient, amount);
    }

    /// @notice After 72h, anyone can sweep unclaimed social fees to the holders/burn fallback sink
    function sweepExpiredSocialFees(PoolId poolId, address quoteToken) external {
        PoolConfig storage cfg = poolConfigs[poolId];
        if (!cfg.initialized || cfg.socialHash == bytes32(0)) revert InvalidRecipient();
        if (cfg.socialClaimed) revert AlreadyClaimed();
        if (block.timestamp <= cfg.socialDeadline) revert ClaimWindowActive();

        uint256 amount = socialEscrowBalances[poolId][quoteToken];
        if (amount == 0) revert NothingToClaim();

        socialEscrowBalances[poolId][quoteToken] = 0;
        cfg.socialExpiredSwept = true;

        bool ok = IERC20Minimal(quoteToken).transfer(holdersFallbackSink, amount);
        if (!ok) revert TransferFailed();

        emit UnclaimedSocialFeesSwept(poolId, quoteToken, holdersFallbackSink, amount);
    }

    /// @notice Helper to compute deterministic social hash for off-chain/on-chain parity
    function computeSocialHash(string calldata platform, string calldata handleLower) external pure returns (bytes32) {
        return keccak256(abi.encodePacked(platform, ":", handleLower));
    }
}
