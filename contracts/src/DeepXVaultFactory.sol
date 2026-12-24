// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/access/Ownable.sol";
import "./DeepXVault.sol";

/// @title DeepXVaultFactory
/// @notice Factory and registry for DeepX leveraged stock vaults on Ink Chain
contract DeepXVaultFactory is Ownable {
    struct VaultInfo {
        address vault;
        address anchorToken;
        string name;
        string symbol;
        string underlyingSymbol;
        uint8 leverage;
        uint256 tvlCapAnchor;
    }

    address public treasury;
    address[] public allVaults;
    mapping(address => VaultInfo) public vaultInfo;

    event VaultCreated(
        address indexed vault,
        address indexed anchorToken,
        string symbol,
        uint8 leverage,
        uint256 tvlCapAnchor
    );

    constructor(address treasury_, address initialOwner_) Ownable(initialOwner_) {
        require(treasury_ != address(0), "Zero treasury");
        treasury = treasury_;
    }

    function createVault(
        string calldata name_,
        string calldata symbol_,
        address anchorToken_,
        string calldata underlyingSymbol_,
        uint8 leverage_,
        uint256 tvlCapAnchor_,
        uint256 initialNavPerShareE18_,
        uint256 initialReferencePriceUsd8_
    ) external onlyOwner returns (address vaultAddr) {
        DeepXVault vault = new DeepXVault(
            name_,
            symbol_,
            anchorToken_,
            underlyingSymbol_,
            leverage_,
            tvlCapAnchor_,
            initialNavPerShareE18_,
            initialReferencePriceUsd8_,
            treasury,
            owner()
        );
        vaultAddr = address(vault);
        allVaults.push(vaultAddr);
        vaultInfo[vaultAddr] = VaultInfo({
            vault: vaultAddr,
            anchorToken: anchorToken_,
            name: name_,
            symbol: symbol_,
            underlyingSymbol: underlyingSymbol_,
            leverage: leverage_,
            tvlCapAnchor: tvlCapAnchor_
        });

        emit VaultCreated(vaultAddr, anchorToken_, symbol_, leverage_, tvlCapAnchor_);
    }

    function getVaultCount() external view returns (uint256) {
        return allVaults.length;
    }

    function getAllVaults() external view returns (VaultInfo[] memory list) {
        list = new VaultInfo[](allVaults.length);
        for (uint256 i = 0; i < allVaults.length; i++) {
            list[i] = vaultInfo[allVaults[i]];
        }
    }
}
