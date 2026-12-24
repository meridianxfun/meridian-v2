import { HardhatUserConfig } from "hardhat/config";
import "@nomicfoundation/hardhat-toolbox";

const DEPLOYER_KEY = process.env.INK_DEPLOYER_KEY || "0x" + "11".repeat(32);

const config: HardhatUserConfig = {
  solidity: {
    version: "0.8.24",
    settings: {
      optimizer: {
        enabled: true,
        runs: 10,
      },
      viaIR: true,
    },
  },
  paths: {
    sources: "./src",
    tests: "./test",
    cache: "./cache",
    artifacts: "./artifacts",
  },
  networks: {
    hardhat: {
      chainId: 31337,
    },
    inkSepolia: {
      url: process.env.INK_SEPOLIA_RPC || "https://rpc-gel-sepolia.inkonchain.com",
      chainId: 763373,
      accounts: [DEPLOYER_KEY],
    },
    inkMainnet: {
      url: process.env.INK_MAINNET_RPC || "https://rpc-gel.inkonchain.com",
      chainId: 57073,
      accounts: [DEPLOYER_KEY],
    },
  },
  etherscan: {
    apiKey: {
      inkMainnet: "empty",
    },
    customChains: [
      {
        network: "inkMainnet",
        chainId: 57073,
        urls: {
          apiURL: "https://explorer.inkonchain.com/api",
          browserURL: "https://explorer.inkonchain.com",
        },
      },
    ],
  },
  sourcify: {
    enabled: true,
  },
};

export default config;
