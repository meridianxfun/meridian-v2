// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title DeepPool
/// @notice Constant-product AMM pool anchored to an official Ink xStock with configurable trade fee,
///         multi-recipient fee splits, and optional 60s decaying anti-snipe protection.
contract DeepPool is ReentrancyGuard {
    using SafeERC20 for IERC20;

    address public constant DEAD = 0x000000000000000000000000000000000000dEaD;
    uint256 public constant BPS = 10_000;
    uint256 public constant ANTI_SNIPE_START_BPS = 2_500; // 25% opening buy fee
    uint256 public constant ANTI_SNIPE_DURATION = 60;     // decays linearly over 60s

    IERC20 public immutable token;
    IERC20 public immutable anchorToken;
    address public immutable factory;
    address public immutable creator;
    address public immutable treasury;

    uint16 public immutable tradeFeeBps; // 100..1000 (1%..10%)
    uint8 public immutable feeMode;      // 0=wallet, 1=burn/holders, 2=split
    bool public immutable antiSnipeEnabled;
    uint256 public immutable launchedAt;

    address[] public feeRecipients;
    uint16[] public feeSharesBps;

    uint256 public virtualAnchorReserve;
    uint256 public realAnchorReserve;
    uint256 public tokenReserve;

    uint256 public accruedAnchorCreatorFees;
    uint256 public accruedAnchorTreasuryFees;
    uint256 public accruedTokenBurnFees;

    uint256 public totalAnchorFeesClaimed;
    uint256 public totalTokensBurned;
    uint256 public totalAnchorVolume;
    uint256 public tradeCount;

    event Swap(
        address indexed trader,
        bool isBuy,
        uint256 anchorAmount,
        uint256 tokenAmount,
        uint256 spotPriceE18,
        uint256 timestamp
    );

    event FeesCycled(
        address indexed caller,
        uint256 tokensBurned,
        uint256 creatorAnchorPaid,
        uint256 treasuryAnchorPaid
    );

    constructor(
        address token_,
        address anchorToken_,
        address creator_,
        address treasury_,
        uint256 virtualAnchorReserve_,
        uint256 initialTokenReserve_,
        uint16 tradeFeeBps_,
        uint8 feeMode_,
        address[] memory feeRecipients_,
        uint16[] memory feeSharesBps_,
        bool antiSnipeEnabled_
    ) {
        require(token_ != address(0) && anchorToken_ != address(0), "Zero addr");
        require(virtualAnchorReserve_ > 0 && initialTokenReserve_ > 0, "Zero reserve");
        require(tradeFeeBps_ >= 100 && tradeFeeBps_ <= 1000, "Fee out of range");

        factory = msg.sender;
        token = IERC20(token_);
        anchorToken = IERC20(anchorToken_);
        creator = creator_;
        treasury = treasury_;
        virtualAnchorReserve = virtualAnchorReserve_;
        tokenReserve = initialTokenReserve_;
        tradeFeeBps = tradeFeeBps_;
        feeMode = feeMode_;
        antiSnipeEnabled = antiSnipeEnabled_;
        launchedAt = block.timestamp;

        if (feeRecipients_.length > 0) {
            require(feeRecipients_.length <= 4 && feeRecipients_.length == feeSharesBps_.length, "Bad split");
            uint256 sum;
            for (uint256 i = 0; i < feeRecipients_.length; i++) {
                require(feeRecipients_[i] != address(0) && feeSharesBps_[i] > 0, "Bad recipient");
                feeRecipients.push(feeRecipients_[i]);
                feeSharesBps.push(feeSharesBps_[i]);
                sum += feeSharesBps_[i];
            }
            require(sum == BPS, "Split must sum to 10000");
        } else {
            feeRecipients.push(creator_);
            feeSharesBps.push(uint16(BPS));
        }
    }

    function getFeeRecipients() external view returns (address[] memory, uint16[] memory) {
        return (feeRecipients, feeSharesBps);
    }

    function effectiveAnchorReserve() public view returns (uint256) {
        return virtualAnchorReserve + realAnchorReserve;
    }

    function spotPriceE18() public view returns (uint256) {
        if (tokenReserve == 0) return 0;
        return (effectiveAnchorReserve() * 1e18) / tokenReserve;
    }

    /// @notice Current effective buy fee in bps (accounts for 60s anti-snipe decay; creator first buy exempt)
    function currentBuyFeeBps(address buyer) public view returns (uint256) {
        if (!antiSnipeEnabled || buyer == factory) return tradeFeeBps;
        uint256 elapsed = block.timestamp - launchedAt;
        if (elapsed >= ANTI_SNIPE_DURATION || ANTI_SNIPE_START_BPS <= tradeFeeBps) {
            return tradeFeeBps;
        }
        uint256 extra = ((ANTI_SNIPE_START_BPS - tradeFeeBps) * (ANTI_SNIPE_DURATION - elapsed)) / ANTI_SNIPE_DURATION;
        return tradeFeeBps + extra;
    }

    function quoteBuy(uint256 anchorAmountIn) public view returns (uint256 tokenOut, uint256 anchorFee) {
        if (anchorAmountIn == 0) return (0, 0);
        uint256 feeBps = currentBuyFeeBps(msg.sender);
        anchorFee = (anchorAmountIn * feeBps) / BPS;
        uint256 netAnchorIn = anchorAmountIn - anchorFee;
        uint256 effAnchor = effectiveAnchorReserve();
        tokenOut = (netAnchorIn * tokenReserve) / (effAnchor + netAnchorIn);
        if (feeMode == 1) {
            uint256 burnCut = (tokenOut * (tradeFeeBps / 2)) / BPS;
            tokenOut -= burnCut;
        }
    }

    function quoteSell(uint256 tokenAmountIn) public view returns (uint256 anchorOut, uint256 tokenBurnCut) {
        if (tokenAmountIn == 0) return (0, 0);
        tokenBurnCut = feeMode == 1 ? (tokenAmountIn * (tradeFeeBps / 2)) / BPS : 0;
        uint256 netTokenIn = tokenAmountIn - tokenBurnCut;
        uint256 effAnchor = effectiveAnchorReserve();
        uint256 grossAnchorOut = (netTokenIn * effAnchor) / (tokenReserve + netTokenIn);
        if (grossAnchorOut > realAnchorReserve) {
            grossAnchorOut = realAnchorReserve;
        }
        uint256 anchorFee = (grossAnchorOut * tradeFeeBps) / BPS;
        anchorOut = grossAnchorOut - anchorFee;
    }

    function buy(uint256 anchorAmountIn, uint256 minTokenOut) external nonReentrant returns (uint256 tokenOut) {
        require(anchorAmountIn > 0, "Zero input");
        anchorToken.safeTransferFrom(msg.sender, address(this), anchorAmountIn);

        uint256 feeBps = currentBuyFeeBps(msg.sender);
        uint256 anchorFee = (anchorAmountIn * feeBps) / BPS;
        uint256 netAnchorIn = anchorAmountIn - anchorFee;

        uint256 effAnchor = effectiveAnchorReserve();
        uint256 rawTokenOut = (netAnchorIn * tokenReserve) / (effAnchor + netAnchorIn);
        require(rawTokenOut > 0 && rawTokenOut < tokenReserve, "Insufficient liquidity");

        uint256 burnCut = feeMode == 1 ? (rawTokenOut * (tradeFeeBps / 2)) / BPS : 0;
        tokenOut = rawTokenOut - burnCut;
        require(tokenOut >= minTokenOut, "Slippage exceeded");

        realAnchorReserve += netAnchorIn;
        tokenReserve -= rawTokenOut;

        // 60% to chosen recipients, 40% to ONYX protocol treasury
        uint256 recipientShare = (anchorFee * 6000) / BPS;
        uint256 treasuryShare = anchorFee - recipientShare;
        accruedAnchorCreatorFees += recipientShare;
        accruedAnchorTreasuryFees += treasuryShare;
        accruedTokenBurnFees += burnCut;

        totalAnchorVolume += anchorAmountIn;
        tradeCount += 1;

        token.safeTransfer(msg.sender, tokenOut);
        emit Swap(msg.sender, true, anchorAmountIn, tokenOut, spotPriceE18(), block.timestamp);
    }

    function sell(uint256 tokenAmountIn, uint256 minAnchorOut) external nonReentrant returns (uint256 anchorOut) {
        require(tokenAmountIn > 0, "Zero input");
        token.safeTransferFrom(msg.sender, address(this), tokenAmountIn);

        uint256 burnCut = feeMode == 1 ? (tokenAmountIn * (tradeFeeBps / 2)) / BPS : 0;
        uint256 netTokenIn = tokenAmountIn - burnCut;

        uint256 effAnchor = effectiveAnchorReserve();
        uint256 grossAnchorOut = (netTokenIn * effAnchor) / (tokenReserve + netTokenIn);
        require(grossAnchorOut <= realAnchorReserve, "Exceeds real anchor reserve");

        uint256 anchorFee = (grossAnchorOut * tradeFeeBps) / BPS;
        anchorOut = grossAnchorOut - anchorFee;
        require(anchorOut >= minAnchorOut, "Slippage exceeded");

        tokenReserve += netTokenIn;
        realAnchorReserve -= grossAnchorOut;

        uint256 recipientShare = (anchorFee * 6000) / BPS;
        uint256 treasuryShare = anchorFee - recipientShare;
        accruedAnchorCreatorFees += recipientShare;
        accruedAnchorTreasuryFees += treasuryShare;
        accruedTokenBurnFees += burnCut;

        totalAnchorVolume += anchorOut;
        tradeCount += 1;

        anchorToken.safeTransfer(msg.sender, anchorOut);
        emit Swap(msg.sender, false, anchorOut, tokenAmountIn, spotPriceE18(), block.timestamp);
    }

    function cycleFees() external nonReentrant {
        uint256 burnAmt = accruedTokenBurnFees;
        uint256 creatorAmt = accruedAnchorCreatorFees;
        uint256 treasuryAmt = accruedAnchorTreasuryFees;
        require(burnAmt > 0 || creatorAmt > 0 || treasuryAmt > 0, "No fees to cycle");

        accruedTokenBurnFees = 0;
        accruedAnchorCreatorFees = 0;
        accruedAnchorTreasuryFees = 0;

        if (burnAmt > 0) {
            totalTokensBurned += burnAmt;
            token.safeTransfer(DEAD, burnAmt);
        }
        if (creatorAmt > 0) {
            totalAnchorFeesClaimed += creatorAmt;
            uint256 len = feeRecipients.length;
            uint256 sent;
            for (uint256 i = 0; i < len; i++) {
                uint256 part = i == len - 1 ? creatorAmt - sent : (creatorAmt * feeSharesBps[i]) / BPS;
                sent += part;
                if (part > 0) {
                    anchorToken.safeTransfer(feeRecipients[i], part);
                }
            }
        }
        if (treasuryAmt > 0) {
            totalAnchorFeesClaimed += treasuryAmt;
            anchorToken.safeTransfer(treasury, treasuryAmt);
        }

        emit FeesCycled(msg.sender, burnAmt, creatorAmt, treasuryAmt);
    }
}
