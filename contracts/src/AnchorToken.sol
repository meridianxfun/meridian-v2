// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/access/Ownable.sol";

/// @title AnchorToken
/// @notice Tokenized stock/market anchor asset on Ink Chain with testnet faucet support
contract AnchorToken is ERC20, Ownable {
    uint256 public priceUsd8; // USD price with 8 decimals (e.g. 135_00000000 = $135.00)
    uint256 public faucetAmount;
    bool public faucetEnabled;

    event PriceUpdated(uint256 oldPrice, uint256 newPrice);
    event FaucetClaimed(address indexed user, uint256 amount);

    constructor(
        string memory name_,
        string memory symbol_,
        uint256 initialPriceUsd8_,
        uint256 faucetAmount_,
        bool faucetEnabled_,
        address initialOwner_
    ) ERC20(name_, symbol_) Ownable(initialOwner_) {
        priceUsd8 = initialPriceUsd8_;
        faucetAmount = faucetAmount_;
        faucetEnabled = faucetEnabled_;
    }

    function faucet() external {
        require(faucetEnabled, "Faucet disabled");
        _mint(msg.sender, faucetAmount);
        emit FaucetClaimed(msg.sender, faucetAmount);
    }

    function mint(address to, uint256 amount) external onlyOwner {
        _mint(to, amount);
    }

    function setPriceUsd8(uint256 newPriceUsd8) external onlyOwner {
        require(newPriceUsd8 > 0, "Invalid price");
        uint256 old = priceUsd8;
        priceUsd8 = newPriceUsd8;
        emit PriceUpdated(old, newPriceUsd8);
    }

    function setFaucet(bool enabled, uint256 amount) external onlyOwner {
        faucetEnabled = enabled;
        faucetAmount = amount;
    }
}
