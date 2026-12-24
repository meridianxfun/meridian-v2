<div align="center">

# MERIDIAN

**The house of all launches on Ink — permissionless xStocks & crypto launchpad + MeridianX leveraged vaults.**

Launch tokens directly onto official Uniswap V3 pools paired against 47 Ink Mainnet assets, with single-sided bonding curves, automated fee cycling, and instant DexScreener indexing.

[![Licence: MIT](https://img.shields.io/badge/licence-MIT-0B0D12)](LICENSE)
[![Solidity](https://img.shields.io/badge/Solidity-0.8.24-0B0D12)](contracts)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-0B0D12)](web)
[![Chain](https://img.shields.io/badge/Ink%20Mainnet-57073-059669?labelColor=0B0D12)](https://explorer.inkonchain.com)
[![DEX](https://img.shields.io/badge/Uniswap%20V3-Live-6D28D9?labelColor=0B0D12)](https://meridianx.fun/tokens)
[![Site](https://img.shields.io/badge/meridianx.fun-live-0B0D12)](https://meridianx.fun)
[![X](https://img.shields.io/badge/%40meridianxfun-follow-0B0D12)](https://x.com/meridianxfun)

[App](https://meridianx.fun) · [Markets](https://meridianx.fun/tokens) · [Launch Studio](https://meridianx.fun/create) · [MeridianX Vaults](https://meridianx.fun/deepx) · [Docs](https://meridianx.fun/docs) · [Changelog](CHANGELOG.md)

![MERIDIAN Home](docs/screenshots/home.png)

</div>

## The idea

Most token launchpads restrict creators to a single native gas pair and trap liquidity inside isolated bonding curves until graduation.

> **MERIDIAN pairs every launch directly against real Ink Mainnet assets — tokenized equities (xStocks) and major crypto — on official Uniswap V3 pools from block one.**

- **47 Official Ink Pairs**: 30 tokenized equities & ETFs (`NVDAx`, `AAPLx`, `TSLAx`, `wSPYx`, `wQQQx`, `AMZNx`, `COINx`, `PLTRx`, and more) plus 17 crypto anchors (`ETH`, `USDC`, `USDT0`, `kBTC`, `QUOTRON`, `weETH`, `LINK`, and more).
- **Single-Sided Uniswap V3 Bonding Curve**: Zero upfront LP capital, ~$4,000 opening market cap, permanently locked LP NFT inside `MeridianV3Factory`, and automatic DexScreener indexing from the very first trade.
- **Configurable Fees & Auto-Burn**: 1%–10% fee tiers with creator, holder-distribution, or multi-wallet split routing. Anyone can call `collectFees()` — 80% of anchor fees route to configured recipients, 20% to protocol treasury, and token fees are automatically burned.
- **MeridianX Leveraged Vaults**: Mint and redeem 2×–5× leveraged ERC-20 shares backed by official Ink xStocks with transparent on-chain NAV and 0.30% mint/redeem fees.
- **Privy + Wallet Onboarding**: Sign in via Email, Google, X, Discord (with an automatic Ink Mainnet embedded wallet) or connect any EIP-6963 browser wallet.

## What it looks like

| Markets Explorer | 5-Step Launch Studio |
| --- | --- |
| ![Markets](docs/screenshots/markets.png) | ![Launch Studio](docs/screenshots/create.png) |

| MeridianX Leveraged Vaults | Documentation |
| --- | --- |
| ![MeridianX Vaults](docs/screenshots/vaults.png) | ![Docs](docs/screenshots/docs.png) |

<details>
<summary>Mobile view (390×844)</summary>

| Home, 390px |
| --- |
| ![Mobile Home](docs/screenshots/mobile.png) |

</details>

## Smart Contracts (Ink Mainnet · Chain ID `57073`)

| Contract | Address | Notes |
| --- | --- | --- |
| `MeridianV3Factory` | [`0x7c504193ce1aC4Ae4C54187CB7ce526c135c88bc`](https://explorer.inkonchain.com/address/0x7c504193ce1aC4Ae4C54187CB7ce526c135c88bc) | Verified on Ink Explorer · holds locked LP NFTs |
| Uniswap V3 Factory | [`0x640887A9ba3A9C53Ed27D0F7e8246A4F933f3424`](https://explorer.inkonchain.com/address/0x640887A9ba3A9C53Ed27D0F7e8246A4F933f3424) | Official Ink Uniswap V3 deployment |
| Nonfungible Position Manager | [`0xC0836E5B058BBE22ae2266e1AC488A1A0fD8DCE8`](https://explorer.inkonchain.com/address/0xC0836E5B058BBE22ae2266e1AC488A1A0fD8DCE8) | Single-sided LP minting & fee collection |
| SwapRouter02 | [`0x177778F19E89dD1012BdBe603F144088A95C4B53`](https://explorer.inkonchain.com/address/0x177778F19E89dD1012BdBe603F144088A95C4B53) | On-chain swaps with native ETH auto-wrap |
| QuoterV2 | [`0x96b572D2d880cf2Fa2563651BD23ADE6f5516652`](https://explorer.inkonchain.com/address/0x96b572D2d880cf2Fa2563651BD23ADE6f5516652) | Live on-chain swap quotes |

## Repository Structure

```text
meridian/
├── contracts/          # Solidity smart contracts, Hardhat config, deployment scripts & tests
│   ├── src/
│   │   ├── MeridianV3Factory.sol
│   │   ├── DeepXVaultFactory.sol
│   │   ├── DeepXVault.sol
│   │   └── DeepToken.sol
│   ├── scripts/
│   └── test/
├── web/                # React + TypeScript + Vite + Tailwind + viem + Privy frontend
│   ├── public/
│   └── src/
│       ├── components/
│       ├── config/
│       ├── context/
│       ├── hooks/
│       └── pages/
└── docs/               # Documentation & product screenshots
```

## Quick Start

### Frontend (`web/`)

```bash
cd web
npm install
# Optional: enable Privy social/email login & embedded wallets
echo "VITE_PRIVY_APP_ID=your_privy_app_id" > .env
npm run dev
```

### Smart Contracts (`contracts/`)

```bash
cd contracts
npm install
npx hardhat compile
npx hardhat test
```

## Security & Licence

- See [SECURITY.md](SECURITY.md) for responsible disclosure.
- Licensed under the [MIT License](LICENSE).
