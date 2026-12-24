// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title DeepXVault
/// @notice Tokenized leveraged stock vault (1x / 3x / 5x) on Ink Chain — no margin account, no liquidations
contract DeepXVault is ERC20, Ownable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint256 public constant FEE_BPS = 30; // 0.30% mint/redeem fee
    uint256 public constant BPS = 10_000;
    uint256 public constant MIN_NAV = 1e14; // $0.0001 floor to prevent zero-division

    IERC20 public immutable anchorToken;
    string public underlyingSymbol;
    uint8 public immutable leverage; // 1, 3, or 5
    uint256 public tvlCapAnchor; // Max anchor tokens accepted
    uint256 public navPerShareE18; // Value of 1 vault share in anchorToken (18 decimals)
    uint256 public lastReferencePriceUsd8;
    address public treasury;

    uint256 public totalAnchorDeposited;

    event Minted(address indexed user, uint256 anchorIn, uint256 sharesOut, uint256 navPerShareE18);
    event Redeemed(address indexed user, uint256 sharesIn, uint256 anchorOut, uint256 navPerShareE18);
    event Rebalanced(uint256 oldPriceUsd8, uint256 newPriceUsd8, uint256 oldNavE18, uint256 newNavE18);

    constructor(
        string memory name_,
        string memory symbol_,
        address anchorToken_,
        string memory underlyingSymbol_,
        uint8 leverage_,
        uint256 tvlCapAnchor_,
        uint256 initialNavPerShareE18_,
        uint256 initialReferencePriceUsd8_,
        address treasury_,
        address initialOwner_
    ) ERC20(name_, symbol_) Ownable(initialOwner_) {
        require(anchorToken_ != address(0) && treasury_ != address(0), "Zero addr");
        require(leverage_ >= 1 && leverage_ <= 5, "Leverage 1-5x");
        require(initialNavPerShareE18_ >= MIN_NAV, "Invalid NAV");
        anchorToken = IERC20(anchorToken_);
        underlyingSymbol = underlyingSymbol_;
        leverage = leverage_;
        tvlCapAnchor = tvlCapAnchor_;
        navPerShareE18 = initialNavPerShareE18_;
        lastReferencePriceUsd8 = initialReferencePriceUsd8_;
        treasury = treasury_;
    }

    function vaultBalanceAnchor() public view returns (uint256) {
        return anchorToken.balanceOf(address(this));
    }

    function quoteMint(uint256 anchorAmountIn) public view returns (uint256 sharesOut, uint256 fee) {
        if (anchorAmountIn == 0) return (0, 0);
        fee = (anchorAmountIn * FEE_BPS) / BPS;
        uint256 net = anchorAmountIn - fee;
        sharesOut = (net * 1e18) / navPerShareE18;
    }

    function quoteRedeem(uint256 sharesIn) public view returns (uint256 anchorOut, uint256 fee) {
        if (sharesIn == 0) return (0, 0);
        uint256 gross = (sharesIn * navPerShareE18) / 1e18;
        uint256 bal = anchorToken.balanceOf(address(this));
        if (gross > bal) gross = bal;
        fee = (gross * FEE_BPS) / BPS;
        anchorOut = gross - fee;
    }

    /// @notice Deposit anchorToken to mint leveraged vault shares
    function mint(uint256 anchorAmountIn) external nonReentrant returns (uint256 sharesOut) {
        require(anchorAmountIn > 0, "Zero input");
        require(vaultBalanceAnchor() + anchorAmountIn <= tvlCapAnchor, "Exceeds TVL cap");

        anchorToken.safeTransferFrom(msg.sender, address(this), anchorAmountIn);

        uint256 fee = (anchorAmountIn * FEE_BPS) / BPS;
        uint256 net = anchorAmountIn - fee;
        sharesOut = (net * 1e18) / navPerShareE18;
        require(sharesOut > 0, "Zero shares");

        if (fee > 0) {
            anchorToken.safeTransfer(treasury, fee);
        }

        totalAnchorDeposited += net;
        _mint(msg.sender, sharesOut);
        emit Minted(msg.sender, anchorAmountIn, sharesOut, navPerShareE18);
    }

    /// @notice Burn leveraged vault shares to redeem anchorToken at current NAV
    function redeem(uint256 sharesIn) external nonReentrant returns (uint256 anchorOut) {
        require(sharesIn > 0, "Zero shares");
        uint256 gross = (sharesIn * navPerShareE18) / 1e18;
        uint256 bal = anchorToken.balanceOf(address(this));
        if (gross > bal) {
            gross = bal;
        }
        require(gross > 0, "Empty vault");

        uint256 fee = (gross * FEE_BPS) / BPS;
        anchorOut = gross - fee;

        _burn(msg.sender, sharesIn);
        if (fee > 0) {
            anchorToken.safeTransfer(treasury, fee);
        }
        anchorToken.safeTransfer(msg.sender, anchorOut);
        emit Redeemed(msg.sender, sharesIn, anchorOut, navPerShareE18);
    }

    /// @notice Rebalance NAV based on underlying stock price movement * leverage
    function rebalance(uint256 newPriceUsd8) external onlyOwner {
        require(newPriceUsd8 > 0, "Invalid price");
        uint256 oldPrice = lastReferencePriceUsd8;
        uint256 oldNav = navPerShareE18;

        int256 delta = int256(newPriceUsd8) - int256(oldPrice);
        int256 leveredReturnBps = (delta * int256(uint256(leverage)) * int256(BPS)) / int256(oldPrice);
        int256 multiplierBps = int256(BPS) + leveredReturnBps;

        uint256 newNav;
        if (multiplierBps <= 100) {
            newNav = MIN_NAV;
        } else {
            newNav = (oldNav * uint256(multiplierBps)) / BPS;
            if (newNav < MIN_NAV) newNav = MIN_NAV;
        }

        lastReferencePriceUsd8 = newPriceUsd8;
        navPerShareE18 = newNav;
        emit Rebalanced(oldPrice, newPriceUsd8, oldNav, newNav);
    }

    function setTvlCap(uint256 newCapAnchor) external onlyOwner {
        tvlCapAnchor = newCapAnchor;
    }
}
