import { defineChain, type Chain } from "viem";
import { mainnet, base, optimism, arbitrum } from "viem/chains";

export const inkMainnet: Chain = defineChain({
  id: 57073,
  name: "Ink Mainnet",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: {
    default: { http: ["https://rpc-gel.inkonchain.com"] },
  },
  blockExplorers: {
    default: { name: "Ink Explorer", url: "https://explorer.inkonchain.com" },
  },
  contracts: {
    multicall3: {
      address: "0xcA11bde05977b3631167028862bE2a173976CA11",
    },
  },
});

export interface NetworkConfig {
  chain: Chain;
  id: number;
  hexId: `0x${string}`;
  name: string;
  shortName: string;
  rpcUrl: string;
  explorerUrl: string;
  accent: string;
  isPrimary?: boolean;
}

export const NETWORKS: NetworkConfig[] = [
  {
    chain: inkMainnet,
    id: 57073,
    hexId: "0xdef1",
    name: "Ink Mainnet",
    shortName: "Ink",
    rpcUrl: "https://rpc-gel.inkonchain.com",
    explorerUrl: "https://explorer.inkonchain.com",
    accent: "#7C3AED",
    isPrimary: true,
  },
  {
    chain: mainnet,
    id: 1,
    hexId: "0x1",
    name: "Ethereum",
    shortName: "ETH",
    rpcUrl: "https://ethereum-rpc.publicnode.com",
    explorerUrl: "https://etherscan.io",
    accent: "#627EEA",
  },
  {
    chain: base,
    id: 8453,
    hexId: "0x2105",
    name: "Base",
    shortName: "Base",
    rpcUrl: "https://mainnet.base.org",
    explorerUrl: "https://basescan.org",
    accent: "#0052FF",
  },
  {
    chain: optimism,
    id: 10,
    hexId: "0xa",
    name: "Optimism",
    shortName: "OP",
    rpcUrl: "https://mainnet.optimism.io",
    explorerUrl: "https://optimistic.etherscan.io",
    accent: "#FF0420",
  },
  {
    chain: arbitrum,
    id: 42161,
    hexId: "0xa4b1",
    name: "Arbitrum One",
    shortName: "ARB",
    rpcUrl: "https://arb1.arbitrum.io/rpc",
    explorerUrl: "https://arbiscan.io",
    accent: "#28A0F0",
  },
];

export function getNetwork(chainId: number): NetworkConfig {
  return NETWORKS.find((n) => n.id === chainId) || NETWORKS[0];
}

export interface TokenConfig {
  symbol: string;
  name: string;
  address: `0x${string}` | "NATIVE";
  decimals: number;
  category: "native" | "crypto" | "xstock" | "meridian";
  logo?: string;
  fallbackPriceUsd?: number;
}

export const INK_CONTRACTS = {
  WETH: "0x4200000000000000000000000000000000000006" as `0x${string}`,
  USDC: "0x2D270e6886d130D724215A266106e6832161EAEd" as `0x${string}`,
  USDT0: "0x0200C29006150606B650577BBE7B6248F58470c1" as `0x${string}`,
  MRDN: "0xe7d95AF2A587407fCEfc732c8755c3A693bf37E6" as `0x${string}`,
  SWAP_ROUTER_02: "0x177778F19E89dD1012BdBe603F144088A95C4B53" as `0x${string}`,
  QUOTER_V2: "0x96b572D2d880cf2Fa2563651BD23ADE6f5516652" as `0x${string}`,
  STAKING: "0xc2842f9e1a65c846cdb362d55fdb2e65a100577a" as `0x${string}`,
};

export const INK_TOKENS: TokenConfig[] = [
  {
    symbol: "ETH",
    name: "Ether",
    address: "NATIVE",
    decimals: 18,
    category: "native",
    logo: "https://app.hyperliquid.xyz/coins/ETH.svg",
  },
  {
    symbol: "MRDN",
    name: "MERIDIAN",
    address: INK_CONTRACTS.MRDN,
    decimals: 18,
    category: "meridian",
  },
  {
    symbol: "USDC",
    name: "USD Coin",
    address: INK_CONTRACTS.USDC,
    decimals: 6,
    category: "crypto",
    logo: "https://app.hyperliquid.xyz/coins/USDC.svg",
    fallbackPriceUsd: 1,
  },
  {
    symbol: "USDT0",
    name: "Tether USD0",
    address: INK_CONTRACTS.USDT0,
    decimals: 6,
    category: "crypto",
    fallbackPriceUsd: 1,
  },
  {
    symbol: "WETH",
    name: "Wrapped Ether",
    address: INK_CONTRACTS.WETH,
    decimals: 18,
    category: "crypto",
    logo: "https://app.hyperliquid.xyz/coins/ETH.svg",
  },
  {
    symbol: "kBTC",
    name: "Kraken Wrapped BTC",
    address: "0x73E0C0d45E048D25Fc26Fa3159b0aA04BfA4Db98",
    decimals: 8,
    category: "crypto",
    logo: "https://app.hyperliquid.xyz/coins/BTC.svg",
  },
  {
    symbol: "wNVDAx",
    name: "NVIDIA xStock",
    address: "0xa8ddb5Cd96b5222AFe198316E9A57CAA642850D5",
    decimals: 18,
    category: "xstock",
    fallbackPriceUsd: 136.57,
  },
  {
    symbol: "wTSLAx",
    name: "Tesla xStock",
    address: "0xc3FdBe3A68EE5dE461D30415a8165cf9Aefe1171",
    decimals: 18,
    category: "xstock",
    fallbackPriceUsd: 375.74,
  },
  {
    symbol: "wAAPLx",
    name: "Apple xStock",
    address: "0x943BF64D566c32A2Bcd41AC92FB63C111cC9De8f",
    decimals: 18,
    category: "xstock",
    fallbackPriceUsd: 329.82,
  },
];

export function getTokensForChain(chainId: number): TokenConfig[] {
  if (chainId === 57073) return INK_TOKENS;
  return [
    {
      symbol: "ETH",
      name: "Ether",
      address: "NATIVE",
      decimals: 18,
      category: "native",
      logo: "https://app.hyperliquid.xyz/coins/ETH.svg",
    },
  ];
}
