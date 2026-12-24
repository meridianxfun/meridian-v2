// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/token/ERC20/extensions/ERC20Burnable.sol";

/// @title DeepToken
/// @notice Plain fixed-supply ERC-20 token launched via DeepFactory on Ink Chain (no owner, mint, tax, or pause)
contract DeepToken is ERC20, ERC20Burnable {
    uint256 public constant DEFAULT_SUPPLY = 1_000_000_000 * 1e18;

    address public immutable factory;
    address public immutable creator;
    address public immutable anchorToken;
    uint256 public immutable initialSupply;
    address public pool;

    string public imageURI;
    string public description;
    string public socials;
    uint256 public immutable createdAt;

    constructor(
        string memory name_,
        string memory symbol_,
        string memory imageURI_,
        string memory description_,
        string memory socials_,
        address creator_,
        address anchorToken_,
        uint256 supply_
    ) ERC20(name_, symbol_) {
        uint256 mintAmt = supply_ == 0 ? DEFAULT_SUPPLY : supply_;
        factory = msg.sender;
        creator = creator_;
        anchorToken = anchorToken_;
        initialSupply = mintAmt;
        imageURI = imageURI_;
        description = description_;
        socials = socials_;
        createdAt = block.timestamp;
        _mint(msg.sender, mintAmt);
    }

    function setPool(address pool_) external {
        require(msg.sender == factory, "Only factory");
        require(pool == address(0), "Pool already set");
        pool = pool_;
    }
}
