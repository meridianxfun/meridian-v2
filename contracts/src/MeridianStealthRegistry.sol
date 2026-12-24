// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/**
 * @title MeridianStealthRegistry
 * @notice EIP-5564 / EIP-6538 inspired Stealth Meta-Address Registry & Announcer
 *         for MERIDIAN V4 optional private creator fee payouts and shielded transfers on Ink.
 *
 *         Pre-Mainnet / Audit-Ready module — allows creators to publish a stealth meta-address
 *         (spendingPubKey + viewingPubKey) so callers can route ETH or ERC-20 payouts to one-time
 *         stealth addresses without linking the recipient's main wallet on-chain.
 */
contract MeridianStealthRegistry is ReentrancyGuard {
    using SafeERC20 for IERC20;

    /// @notice Default schemeId for secp256k1 stealth addresses (EIP-5564 Scheme 1).
    uint256 public constant SCHEME_ID_SECP256K1 = 1;

    /// @notice registrant => schemeId => encoded stealthMetaAddress (66 bytes: spending + viewing pubkeys)
    mapping(address => mapping(uint256 => bytes)) public stealthMetaAddresses;

    /// @notice Total stealth announcements emitted (for lightweight off-chain scanning)
    uint256 public totalAnnouncements;

    event StealthMetaAddressSet(
        address indexed registrant,
        uint256 indexed schemeId,
        bytes stealthMetaAddress
    );

    event Announcement(
        uint256 indexed schemeId,
        address indexed stealthAddress,
        address indexed caller,
        bytes ephemeralPubKey,
        bytes metadata
    );

    error InvalidMetaAddressLength();
    error InvalidStealthAddress();
    error InvalidAmount();
    error EthTransferFailed();

    /**
     * @notice Register or update caller's stealth meta-address for a given schemeId.
     * @param schemeId Cryptographic scheme identifier (1 = secp256k1).
     * @param stealthMetaAddress Concatenated compressed spending (33B) + viewing (33B) public keys (66B).
     */
    function registerStealthMetaAddress(
        uint256 schemeId,
        bytes calldata stealthMetaAddress
    ) external {
        if (stealthMetaAddress.length != 66) revert InvalidMetaAddressLength();
        stealthMetaAddresses[msg.sender][schemeId] = stealthMetaAddress;
        emit StealthMetaAddressSet(msg.sender, schemeId, stealthMetaAddress);
    }

    /**
     * @notice Emit a standalone EIP-5564 stealth announcement.
     */
    function announce(
        uint256 schemeId,
        address stealthAddress,
        bytes calldata ephemeralPubKey,
        bytes calldata metadata
    ) external {
        if (stealthAddress == address(0)) revert InvalidStealthAddress();
        unchecked {
            ++totalAnnouncements;
        }
        emit Announcement(schemeId, stealthAddress, msg.sender, ephemeralPubKey, metadata);
    }

    /**
     * @notice Forward native ETH to a one-time stealth address and emit the scan announcement atomically.
     */
    function sendEthToStealth(
        address payable stealthAddress,
        bytes calldata ephemeralPubKey,
        bytes calldata metadata
    ) external payable nonReentrant {
        if (stealthAddress == address(0)) revert InvalidStealthAddress();
        if (msg.value == 0) revert InvalidAmount();

        (bool ok, ) = stealthAddress.call{value: msg.value}("");
        if (!ok) revert EthTransferFailed();

        unchecked {
            ++totalAnnouncements;
        }
        emit Announcement(
            SCHEME_ID_SECP256K1,
            stealthAddress,
            msg.sender,
            ephemeralPubKey,
            metadata
        );
    }

    /**
     * @notice Forward an ERC-20 token (e.g. USDC, WETH, xStocks, or creator fee quote) to a stealth address
     *         and emit the EIP-5564 scan announcement atomically.
     */
    function sendTokenToStealth(
        address token,
        address stealthAddress,
        uint256 amount,
        bytes calldata ephemeralPubKey,
        bytes calldata metadata
    ) external nonReentrant {
        if (stealthAddress == address(0) || token == address(0)) revert InvalidStealthAddress();
        if (amount == 0) revert InvalidAmount();

        IERC20(token).safeTransferFrom(msg.sender, stealthAddress, amount);

        unchecked {
            ++totalAnnouncements;
        }
        emit Announcement(
            SCHEME_ID_SECP256K1,
            stealthAddress,
            msg.sender,
            ephemeralPubKey,
            metadata
        );
    }
}
