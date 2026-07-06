import { env } from "@/lib/env";
import { asAddress, getBaseClient, getEthereumClient } from "@/lib/chain";
import { redis } from "@/lib/redis";
import { BEAR_BULL_CONTRACTS } from "@/lib/bear-bull";
import type { AccessTier } from "@/lib/types";

const erc20Abi = [
  {
    name: "balanceOf",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ name: "", type: "uint256" }]
  }
] as const;

const erc721Abi = [
  {
    name: "balanceOf",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "owner", type: "address" }],
    outputs: [{ name: "", type: "uint256" }]
  }
] as const;

const erc1155Abi = [
  {
    name: "balanceOf",
    type: "function",
    stateMutability: "view",
    inputs: [
      { name: "account", type: "address" },
      { name: "id", type: "uint256" }
    ],
    outputs: [{ name: "", type: "uint256" }]
  }
] as const;

async function readBalance(
  address: string,
  contractAddress: string,
  standard: "ERC20" | "ERC721" | "ERC1155",
  tokenId?: bigint,
  network: "ethereum" | "base" = "ethereum"
) {
  const chain = network === "base" ? getBaseClient() : getEthereumClient();
  const user = asAddress(address);
  const contract = asAddress(contractAddress);

  if (standard === "ERC721") {
    return chain.readContract({
      address: contract,
      abi: erc721Abi,
      functionName: "balanceOf",
      args: [user]
    });
  }

  if (standard === "ERC1155") {
    return chain.readContract({
      address: contract,
      abi: erc1155Abi,
      functionName: "balanceOf",
      args: [user, tokenId ?? 0n]
    });
  }

  return chain.readContract({
    address: contract,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: [user]
  });
}

function isZeroAddress(address: string) {
  return /^0x0{40}$/i.test(address);
}

async function safeReadBalance(
  address: string,
  contractAddress: string,
  standard: "ERC20" | "ERC721" | "ERC1155",
  tokenId?: bigint,
  network: "ethereum" | "base" = "ethereum"
) {
  if (isZeroAddress(contractAddress)) {
    return 0n;
  }

  try {
    return await readBalance(address, contractAddress, standard, tokenId, network);
  } catch {
    // If a gate contract is misconfigured/unavailable, treat it as empty balance
    // so other configured gates can still be evaluated.
    return 0n;
  }
}

export async function resolveTier(wallet: string): Promise<AccessTier> {
  const address = wallet.toLowerCase();
  const cacheKey = `holder:tier:bear-bull:v3:${address}`;
  const cached = await redis.get(cacheKey);
  if (cached === "HOLDER") {
    return cached;
  }

  const totalOwned = await getHolderNftCount(address);
  const tier: AccessTier = totalOwned > 0 ? "HOLDER" : "NONE";

  await redis.set(cacheKey, tier, "EX", env.HOLDER_CACHE_TTL_SECONDS);
  return tier;
}

export async function getHolderNftCount(wallet: string) {
  const address = wallet.toLowerCase();
  const cacheKey = `holder:count:bear-bull:v3:${address}`;
  const cached = await redis.get(cacheKey);
  if (cached !== null) {
    const parsed = Number.parseInt(cached, 10);
    if (Number.isFinite(parsed) && parsed >= 0) {
      return parsed;
    }
  }

  const counts = await getHolderCollectionCounts(address);
  const totalOwned = Object.values(counts).reduce((total, count) => total + count, 0);

  await redis.set(cacheKey, String(totalOwned), "EX", env.HOLDER_CACHE_TTL_SECONDS);
  return totalOwned;
}

export async function getHolderCollectionCounts(wallet: string) {
  const address = wallet.toLowerCase();
  const cacheKey = `holder:collections:bear-bull:v2:${address}`;
  const cached = await redis.get(cacheKey);
  if (cached) {
    try {
      return JSON.parse(cached) as Record<(typeof BEAR_BULL_CONTRACTS)[number]["id"], number>;
    } catch {
      await redis.del(cacheKey);
    }
  }

  const balances = await Promise.all(
    BEAR_BULL_CONTRACTS.map((contract) =>
      safeReadBalance(address, contract.address, contract.standard, contract.tokenId, contract.chain ?? "ethereum")
    )
  );
  const counts = Object.fromEntries(
    BEAR_BULL_CONTRACTS.map((contract, index) => [contract.id, Number(balances[index])])
  ) as Record<(typeof BEAR_BULL_CONTRACTS)[number]["id"], number>;

  await redis.set(cacheKey, JSON.stringify(counts), "EX", env.HOLDER_CACHE_TTL_SECONDS);
  return counts;
}
