import {
  createPublicClient,
  createWalletClient,
  formatUnits,
  http,
  parseAbi,
  parseUnits,
} from "viem";
import type { PrivateKeyAccount } from "viem/accounts";
import { getNetwork, getTokensForChain, INK_CONTRACTS, type TokenConfig } from "./chains";

const ERC20_ABI = parseAbi([
  "function balanceOf(address owner) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 value) returns (bool)",
  "function transfer(address to, uint256 value) returns (bool)",
]);

const QUOTER_V2_ABI = parseAbi([
  "function quoteExactInputSingle((address tokenIn, address tokenOut, uint256 amountIn, uint24 fee, uint160 sqrtPriceLimitX96)) returns (uint256 amountOut, uint160 sqrtPriceX96After, uint32 initializedTicksCrossed, uint256 gasEstimate)",
]);

const SWAP_ROUTER_02_ABI = parseAbi([
  "function exactInputSingle((address tokenIn, address tokenOut, uint24 fee, address recipient, uint256 amountIn, uint256 amountOutMinimum, uint160 sqrtPriceLimitX96)) payable returns (uint256 amountOut)",
]);

const WETH_ABI = parseAbi([
  "function deposit() payable",
  "function withdraw(uint256 wad)",
]);

export interface TokenBalanceRow {
  token: TokenConfig;
  rawBalance: bigint;
  formatted: string;
  priceUsd: number;
  valueUsd: number;
}

export function makePublicClient(chainId: number) {
  const net = getNetwork(chainId);
  return createPublicClient({
    chain: net.chain,
    transport: http(net.rpcUrl, { timeout: 12_000 }),
  });
}

export async function fetchLivePricesUsd(): Promise<Record<string, number>> {
  const prices: Record<string, number> = {
    USDC: 1,
    USDT0: 1,
  };
  try {
    const hlRes = await fetch("https://api.hyperliquid.xyz/info", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "allMids" }),
    });
    if (hlRes.ok) {
      const mids = (await hlRes.json()) as Record<string, string>;
      if (mids.ETH) {
        const eth = Number(mids.ETH);
        prices.ETH = eth;
        prices.WETH = eth;
      }
      if (mids.BTC) {
        prices.kBTC = Number(mids.BTC);
      }
    }
  } catch {
    // ignore network error
  }

  try {
    const gtRes = await fetch(
      `https://api.geckoterminal.com/api/v2/simple/networks/ink/token_price/${INK_CONTRACTS.MRDN}`
    );
    if (gtRes.ok) {
      const json = await gtRes.json();
      const map = json?.data?.attributes?.token_prices || {};
      const mrdnPrice = Number(map[INK_CONTRACTS.MRDN.toLowerCase()]);
      if (mrdnPrice > 0) prices.MRDN = mrdnPrice;
    }
  } catch {
    // ignore
  }

  return prices;
}

export async function fetchBalances(
  address: `0x${string}`,
  chainId: number
): Promise<{ rows: TokenBalanceRow[]; totalUsd: number }> {
  const client = makePublicClient(chainId);
  const tokens = getTokensForChain(chainId);
  const [prices, nativeBal] = await Promise.all([
    fetchLivePricesUsd(),
    client.getBalance({ address }).catch(() => 0n),
  ]);

  const erc20Tokens = tokens.filter((t) => t.address !== "NATIVE");
  const erc20Bals = await Promise.all(
    erc20Tokens.map((t) =>
      client
        .readContract({
          address: t.address as `0x${string}`,
          abi: ERC20_ABI,
          functionName: "balanceOf",
          args: [address],
        })
        .catch(() => 0n)
    )
  );

  let ercIdx = 0;
  const rows: TokenBalanceRow[] = tokens.map((token) => {
    const rawBalance = token.address === "NATIVE" ? nativeBal : erc20Bals[ercIdx++] || 0n;
    const formatted = formatUnits(rawBalance, token.decimals);
    const num = Number(formatted);
    const priceUsd = prices[token.symbol] ?? token.fallbackPriceUsd ?? 0;
    const valueUsd = num * priceUsd;
    return { token, rawBalance, formatted, priceUsd, valueUsd };
  });

  // Sort: native ETH first, then by USD value desc, then MRDN/USDC
  rows.sort((a, b) => {
    if (a.token.address === "NATIVE") return -1;
    if (b.token.address === "NATIVE") return 1;
    if (b.valueUsd !== a.valueUsd) return b.valueUsd - a.valueUsd;
    if (a.token.symbol === "MRDN") return -1;
    if (b.token.symbol === "MRDN") return 1;
    return 0;
  });

  const totalUsd = rows.reduce((acc, r) => acc + r.valueUsd, 0);
  return { rows, totalUsd };
}

export async function sendAsset(params: {
  account: PrivateKeyAccount;
  chainId: number;
  token: TokenConfig;
  to: `0x${string}`;
  amount: string;
}): Promise<`0x${string}`> {
  const net = getNetwork(params.chainId);
  const walletClient = createWalletClient({
    account: params.account,
    chain: net.chain,
    transport: http(net.rpcUrl),
  });
  const value = parseUnits(params.amount, params.token.decimals);
  if (params.token.address === "NATIVE") {
    return walletClient.sendTransaction({
      to: params.to,
      value,
    });
  }
  return walletClient.writeContract({
    address: params.token.address,
    abi: ERC20_ABI,
    functionName: "transfer",
    args: [params.to, value],
  });
}

const FEE_TIERS = [10000, 3000, 500, 100] as const;

export async function quoteInkSwap(params: {
  tokenIn: TokenConfig;
  tokenOut: TokenConfig;
  amountIn: string;
}): Promise<{ amountOut: bigint; formattedOut: string; fee: number } | null> {
  const amtIn = parseUnits(params.amountIn || "0", params.tokenIn.decimals);
  if (amtIn <= 0n) return null;

  const addrIn =
    params.tokenIn.address === "NATIVE" ? INK_CONTRACTS.WETH : params.tokenIn.address;
  const addrOut =
    params.tokenOut.address === "NATIVE" ? INK_CONTRACTS.WETH : params.tokenOut.address;

  // Wrap / Unwrap 1:1
  if (addrIn.toLowerCase() === addrOut.toLowerCase()) {
    return {
      amountOut: amtIn,
      formattedOut: formatUnits(amtIn, params.tokenOut.decimals),
      fee: 0,
    };
  }

  const client = makePublicClient(57073);
  let best: { amountOut: bigint; fee: number } | null = null;

  await Promise.all(
    FEE_TIERS.map(async (fee) => {
      try {
        const res = await client.simulateContract({
          address: INK_CONTRACTS.QUOTER_V2,
          abi: QUOTER_V2_ABI,
          functionName: "quoteExactInputSingle",
          args: [
            {
              tokenIn: addrIn,
              tokenOut: addrOut,
              amountIn: amtIn,
              fee,
              sqrtPriceLimitX96: 0n,
            },
          ],
        });
        const out = res.result[0];
        if (!best || out > best.amountOut) {
          best = { amountOut: out, fee };
        }
      } catch {
        // pool tier doesn't exist
      }
    })
  );

  if (!best) return null;
  const chosen = best as { amountOut: bigint; fee: number };
  return {
    amountOut: chosen.amountOut,
    formattedOut: formatUnits(chosen.amountOut, params.tokenOut.decimals),
    fee: chosen.fee,
  };
}

export async function executeInkSwap(params: {
  account: PrivateKeyAccount;
  tokenIn: TokenConfig;
  tokenOut: TokenConfig;
  amountIn: string;
  amountOutMin: bigint;
  fee: number;
}): Promise<`0x${string}`> {
  const net = getNetwork(57073);
  const publicClient = makePublicClient(57073);
  const walletClient = createWalletClient({
    account: params.account,
    chain: net.chain,
    transport: http(net.rpcUrl),
  });

  const amtIn = parseUnits(params.amountIn, params.tokenIn.decimals);
  const addrIn =
    params.tokenIn.address === "NATIVE" ? INK_CONTRACTS.WETH : params.tokenIn.address;
  const addrOut =
    params.tokenOut.address === "NATIVE" ? INK_CONTRACTS.WETH : params.tokenOut.address;

  // ETH <-> WETH direct wrap/unwrap
  if (addrIn.toLowerCase() === addrOut.toLowerCase()) {
    if (params.tokenIn.address === "NATIVE") {
      return walletClient.writeContract({
        address: INK_CONTRACTS.WETH,
        abi: WETH_ABI,
        functionName: "deposit",
        value: amtIn,
      });
    }
    return walletClient.writeContract({
      address: INK_CONTRACTS.WETH,
      abi: WETH_ABI,
      functionName: "withdraw",
      args: [amtIn],
    });
  }

  // Approve ERC-20 if needed
  if (params.tokenIn.address !== "NATIVE") {
    const allowance = await publicClient.readContract({
      address: addrIn,
      abi: ERC20_ABI,
      functionName: "allowance",
      args: [params.account.address, INK_CONTRACTS.SWAP_ROUTER_02],
    });
    if (allowance < amtIn) {
      const approveHash = await walletClient.writeContract({
        address: addrIn,
        abi: ERC20_ABI,
        functionName: "approve",
        args: [INK_CONTRACTS.SWAP_ROUTER_02, amtIn],
      });
      await publicClient.waitForTransactionReceipt({ hash: approveHash });
    }
  }

  return walletClient.writeContract({
    address: INK_CONTRACTS.SWAP_ROUTER_02,
    abi: SWAP_ROUTER_02_ABI,
    functionName: "exactInputSingle",
    args: [
      {
        tokenIn: addrIn,
        tokenOut: addrOut,
        fee: params.fee,
        recipient: params.account.address,
        amountIn: amtIn,
        amountOutMinimum: params.amountOutMin,
        sqrtPriceLimitX96: 0n,
      },
    ],
    value: params.tokenIn.address === "NATIVE" ? amtIn : 0n,
  });
}
