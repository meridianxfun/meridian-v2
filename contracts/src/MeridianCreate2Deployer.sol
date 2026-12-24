// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title MeridianCreate2Deployer
 * @notice Minimal deterministic CREATE2 factory used to deploy MeridianV4Hook at an address
 *         whose lower 14 bits match Uniswap V4's exact hook permission bitmask
 *         (BEFORE_SWAP_FLAG | AFTER_SWAP_FLAG = 0x00C0).
 */
contract MeridianCreate2Deployer {
    event Deployed(address indexed deployedAddress, bytes32 indexed salt);

    error DeployFailed();

    function deploy(bytes32 salt, bytes memory bytecode) external returns (address addr) {
        assembly {
            addr := create2(0, add(bytecode, 0x20), mload(bytecode), salt)
        }
        if (addr == address(0)) revert DeployFailed();
        emit Deployed(addr, salt);
    }
}
