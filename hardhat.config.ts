import { HardhatUserConfig } from "hardhat/config";
import "@nomicfoundation/hardhat-toolbox";
import * as dotenv from "dotenv";

dotenv.config();

/**
 * Hardhat configuration.
 *
 * IPO
 *   INPUT    environment variables from `.env` (see `.env.example`).
 *   PROCESS  assemble the compiler, network, and plugin configuration.
 *   OUTPUT   a `HardhatUserConfig` consumed by every `hardhat` command.
 *
 * Deployment secrets are read from the environment and never committed.
 * `.env` is gitignored; `.env.example` documents the shape without the values.
 */
const { SEPOLIA_RPC_URL, PRIVATE_KEY, ETHERSCAN_API_KEY, COINMARKETCAP_API_KEY } = process.env;

/**
 * Sepolia is registered only when both an RPC URL and a key are present.
 *
 * Without this guard the config would still load, but every command would warn
 * or fail on a malformed account entry for anyone who has just cloned the repo
 * and wants to run the tests. Tests must work with zero configuration.
 */
const sepoliaNetwork =
  SEPOLIA_RPC_URL && PRIVATE_KEY
    ? {
        sepolia: {
          url: SEPOLIA_RPC_URL,
          accounts: [PRIVATE_KEY],
          chainId: 11155111,
        },
      }
    : {};

const config: HardhatUserConfig = {
  solidity: {
    version: "0.8.24",
    settings: {
      optimizer: {
        // The optimizer trades deploy-time compilation for cheaper runtime
        // calls. 200 runs is the standard balance: it assumes each function is
        // called a moderate number of times, rather than optimising purely for
        // deployment size.
        enabled: true,
        runs: 200,
      },
    },
  },

  networks: {
    // In-process chain used by `npm test`. Ephemeral, instant, and free.
    hardhat: {
      chainId: 31337,
    },
    // Persistent local node started with `npm run node`. This is the chain
    // MetaMask connects to for the frontend walkthrough.
    localhost: {
      url: "http://127.0.0.1:8545",
      chainId: 31337,
    },
    ...sepoliaNetwork,
  },

  // Enables `hardhat verify`, which publishes source so anyone can confirm the
  // deployed bytecode matches the audited code. Verification is what makes
  // "trustless" checkable rather than merely asserted.
  etherscan: {
    apiKey: ETHERSCAN_API_KEY ?? "",
  },

  gasReporter: {
    enabled: process.env.REPORT_GAS === "true",
    currency: "USD",
    coinmarketcap: COINMARKETCAP_API_KEY ?? "",
  },

  typechain: {
    outDir: "typechain-types",
    target: "ethers-v6",
  },

  mocha: {
    timeout: 60_000,
  },
};

export default config;
