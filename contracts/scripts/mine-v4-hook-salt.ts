import { ethers } from "ethers";

/**
 * Uniswap V4 Hook Permission Bits (lower 14 bits of hook address: mask 0x3FFF):
 *   BEFORE_SWAP_FLAG = 1 << 7 = 0x0080
 *   AFTER_SWAP_FLAG  = 1 << 6 = 0x0040
 *   Required exact lower-14-bit mask for MeridianV4Hook = 0x00C0
 */
export const V4_HOOK_ALL_FLAGS_MASK = 0x3fffn;
export const V4_BEFORE_SWAP_FLAG = 1n << 7n; // 0x0080
export const V4_AFTER_SWAP_FLAG = 1n << 6n; // 0x0040
export const MERIDIAN_V4_HOOK_FLAGS = V4_BEFORE_SWAP_FLAG | V4_AFTER_SWAP_FLAG; // 0x00C0

export interface MinedHookResult {
  salt: string;
  hookAddress: string;
  iterations: number;
}

/**
 * Mines a deterministic CREATE2 salt such that:
 *   (BigInt(create2Address) & 0x3FFFn) === requiredFlags
 */
export function mineV4HookSalt(
  create2Deployer: string,
  initCodeHash: string,
  requiredFlags: bigint = MERIDIAN_V4_HOOK_FLAGS,
  maxIterations: number = 500_000
): MinedHookResult {
  for (let i = 0; i < maxIterations; i++) {
    const salt = ethers.zeroPadValue(ethers.toBeHex(i), 32);
    const predicted = ethers.getCreate2Address(create2Deployer, salt, initCodeHash);
    if ((BigInt(predicted) & V4_HOOK_ALL_FLAGS_MASK) === requiredFlags) {
      return { salt, hookAddress: predicted, iterations: i + 1 };
    }
  }
  throw new Error(
    `Failed to mine V4 hook salt matching flags 0x${requiredFlags.toString(16)} within ${maxIterations} iterations`
  );
}
