import {
  createPublicClient,
  createWalletClient,
  defineChain,
  formatEther,
  http,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";

interface Env {
  KEEPER_PRIVATE_KEY: string;
  INK_RPC_URL?: string;
  BUYBACK_ENGINE_ADDRESS?: string;
}

const inkMainnet = defineChain({
  id: 57073,
  name: "Ink",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: {
    default: { http: ["https://rpc-gel.inkonchain.com"] },
  },
  blockExplorers: {
    default: { name: "Ink Explorer", url: "https://explorer.inkonchain.com" },
  },
});

const BUYBACK_ENGINE_ABI = [
  {
    type: "function",
    name: "canExecute",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    type: "function",
    name: "pendingBalance",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "minTriggerWei",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "executionCount",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "totalMrdnBurned",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "executeBuyback",
    stateMutability: "nonpayable",
    inputs: [{ name: "minMrdnOut", type: "uint256" }],
    outputs: [
      { name: "mrdnBought", type: "uint256" },
      { name: "mrdnBurned", type: "uint256" },
      { name: "mrdnToStakers", type: "uint256" },
      { name: "wethToStakers", type: "uint256" },
    ],
  },
] as const;

function normalizeKey(raw: string): Hex {
  const trimmed = raw.trim();
  return (trimmed.startsWith("0x") ? trimmed : `0x${trimmed}`) as Hex;
}

async function runKeeperCycle(env: Env) {
  const rpcUrl = env.INK_RPC_URL || "https://rpc-gel.inkonchain.com";
  const engineAddress = (env.BUYBACK_ENGINE_ADDRESS ||
    "0x0Aaf8e4D6748D168995EbC7664470251A6F22769") as Address;

  const publicClient = createPublicClient({
    chain: inkMainnet,
    transport: http(rpcUrl),
  });

  const [ready, pendingWei, minTriggerWei, executionCount, totalMrdnBurned] =
    await Promise.all([
      publicClient.readContract({
        address: engineAddress,
        abi: BUYBACK_ENGINE_ABI,
        functionName: "canExecute",
      }),
      publicClient.readContract({
        address: engineAddress,
        abi: BUYBACK_ENGINE_ABI,
        functionName: "pendingBalance",
      }),
      publicClient.readContract({
        address: engineAddress,
        abi: BUYBACK_ENGINE_ABI,
        functionName: "minTriggerWei",
      }),
      publicClient.readContract({
        address: engineAddress,
        abi: BUYBACK_ENGINE_ABI,
        functionName: "executionCount",
      }),
      publicClient.readContract({
        address: engineAddress,
        abi: BUYBACK_ENGINE_ABI,
        functionName: "totalMrdnBurned",
      }),
    ]);

  const baseStatus = {
    engine: engineAddress,
    chainId: 57073,
    canExecute: ready,
    pendingEth: formatEther(pendingWei),
    minTriggerEth: formatEther(minTriggerWei),
    executionCount: Number(executionCount),
    totalMrdnBurned: formatEther(totalMrdnBurned),
    checkedAt: new Date().toISOString(),
  };

  if (!ready) {
    return { ...baseStatus, action: "skipped_below_threshold" as const };
  }

  if (!env.KEEPER_PRIVATE_KEY) {
    return { ...baseStatus, action: "missing_keeper_secret" as const };
  }

  const account = privateKeyToAccount(normalizeKey(env.KEEPER_PRIVATE_KEY));
  const walletClient = createWalletClient({
    account,
    chain: inkMainnet,
    transport: http(rpcUrl),
  });

  const txHash = await walletClient.writeContract({
    address: engineAddress,
    abi: BUYBACK_ENGINE_ABI,
    functionName: "executeBuyback",
    args: [0n],
    account,
    chain: inkMainnet,
  });

  return {
    ...baseStatus,
    action: "executed_buyback" as const,
    keeper: account.address,
    txHash,
  };
}

export default {
  async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(
      runKeeperCycle(env)
        .then((res) => console.log("[meridian-buyback-keeper]", JSON.stringify(res)))
        .catch((err) => console.error("[meridian-buyback-keeper] error:", err?.message || err))
    );
  },

  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const cors = {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
    };

    try {
      const rpcUrl = env.INK_RPC_URL || "https://rpc-gel.inkonchain.com";
      const engineAddress = (env.BUYBACK_ENGINE_ADDRESS ||
        "0x0Aaf8e4D6748D168995EbC7664470251A6F22769") as Address;

      if (url.pathname === "/trigger" && request.method === "POST") {
        const result = await runKeeperCycle(env);
        return new Response(JSON.stringify(result), { headers: cors });
      }

      const publicClient = createPublicClient({
        chain: inkMainnet,
        transport: http(rpcUrl),
      });

      const [ready, pendingWei, minTriggerWei, executionCount, totalMrdnBurned] =
        await Promise.all([
          publicClient.readContract({
            address: engineAddress,
            abi: BUYBACK_ENGINE_ABI,
            functionName: "canExecute",
          }),
          publicClient.readContract({
            address: engineAddress,
            abi: BUYBACK_ENGINE_ABI,
            functionName: "pendingBalance",
          }),
          publicClient.readContract({
            address: engineAddress,
            abi: BUYBACK_ENGINE_ABI,
            functionName: "minTriggerWei",
          }),
          publicClient.readContract({
            address: engineAddress,
            abi: BUYBACK_ENGINE_ABI,
            functionName: "executionCount",
          }),
          publicClient.readContract({
            address: engineAddress,
            abi: BUYBACK_ENGINE_ABI,
            functionName: "totalMrdnBurned",
          }),
        ]);

      return new Response(
        JSON.stringify({
          service: "meridian-buyback-keeper",
          cron: "* * * * * (every 1 minute)",
          engine: engineAddress,
          chainId: 57073,
          keeperConfigured: Boolean(env.KEEPER_PRIVATE_KEY),
          canExecute: ready,
          pendingEth: formatEther(pendingWei),
          minTriggerEth: formatEther(minTriggerWei),
          executionCount: Number(executionCount),
          totalMrdnBurned: formatEther(totalMrdnBurned),
          checkedAt: new Date().toISOString(),
        }),
        { headers: cors }
      );
    } catch (e: any) {
      return new Response(
        JSON.stringify({ error: e?.message || "Keeper health check failed" }),
        { status: 500, headers: cors }
      );
    }
  },
};
