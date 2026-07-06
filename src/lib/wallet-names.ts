import { namehash, zeroAddress } from "viem";
import { asAddress, getEthereumClient } from "@/lib/chain";
import { env } from "@/lib/env";
import { redis } from "@/lib/redis";
import { db } from "@/lib/db";

const NAME_CACHE_TTL_SECONDS = 60 * 60 * 24;
const RESOLUTION_BATCH_SIZE = 8;
const ENS_REGISTRY_ADDRESS = "0x00000000000C2E074eC69A0dFb2997BA6C7d2e1e";
const ensRegistryAbi = [
  {
    name: "resolver",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "node", type: "bytes32" }],
    outputs: [{ name: "", type: "address" }]
  }
] as const;
const ensNameResolverAbi = [
  {
    name: "name",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "node", type: "bytes32" }],
    outputs: [{ name: "", type: "string" }]
  }
] as const;

export type WalletNames = {
  ensName: string | null;
  openSeaName: string | null;
  profileSlug?: string | null;
  profileName?: string | null;
  profileAvatarUrl?: string | null;
  profileLinked?: boolean;
};

type OpenSeaAccount = {
  username?: string | null;
  name?: string | null;
};

async function getEnsName(wallet: string) {
  try {
    const client = getEthereumClient();
    const node = namehash(`${wallet.slice(2).toLowerCase()}.addr.reverse`);
    const resolver = await client.readContract({
      address: ENS_REGISTRY_ADDRESS,
      abi: ensRegistryAbi,
      functionName: "resolver",
      args: [node]
    });
    if (resolver === zeroAddress) {
      return null;
    }

    const name = await client.readContract({
      address: asAddress(resolver),
      abi: ensNameResolverAbi,
      functionName: "name",
      args: [node]
    });
    return name.trim() || null;
  } catch {
    return null;
  }
}

async function getOpenSeaName(wallet: string) {
  if (!env.OPENSEA_API_KEY) {
    return null;
  }

  try {
    const response = await fetch(`https://api.opensea.io/api/v2/accounts/${wallet}`, {
      headers: {
        accept: "application/json",
        "x-api-key": env.OPENSEA_API_KEY
      },
      signal: AbortSignal.timeout(5_000),
      cache: "no-store"
    });
    if (!response.ok) {
      return null;
    }

    const account = (await response.json()) as OpenSeaAccount;
    return account.username?.trim() || account.name?.trim() || null;
  } catch {
    return null;
  }
}

async function resolveWalletName(wallet: string): Promise<WalletNames> {
  const normalizedWallet = wallet.toLowerCase();
  const cacheMode = env.OPENSEA_API_KEY ? "opensea" : "ens";
  const cacheKey = `wallet:names:v1:${cacheMode}:${normalizedWallet}`;
  const cached = await redis.get(cacheKey);
  if (cached) {
    try {
      return JSON.parse(cached) as WalletNames;
    } catch {
      await redis.del(cacheKey);
    }
  }

  const [ensName, openSeaName] = await Promise.all([
    getEnsName(normalizedWallet),
    getOpenSeaName(normalizedWallet)
  ]);
  const names = { ensName, openSeaName };
  await redis.set(cacheKey, JSON.stringify(names), "EX", NAME_CACHE_TTL_SECONDS);
  return names;
}

export async function resolveWalletNames(wallets: string[]) {
  const uniqueWallets = Array.from(new Set(wallets.map((wallet) => wallet.toLowerCase())));
  const resolved: Record<string, WalletNames> = {};

  for (let index = 0; index < uniqueWallets.length; index += RESOLUTION_BATCH_SIZE) {
    const batch = uniqueWallets.slice(index, index + RESOLUTION_BATCH_SIZE);
    const results = await Promise.all(batch.map(async (wallet) => [wallet, await resolveWalletName(wallet)] as const));
    for (const [wallet, names] of results) {
      resolved[wallet] = names;
    }
  }

  try {
    const linkedWallets = await db.wallet.findMany({
      where: { network: "EVM", address: { in: uniqueWallets } },
      select: { address: true, user: { select: { slug: true, displayName: true, avatarUrl: true } } }
    });
    linkedWallets.forEach((wallet) => {
      resolved[wallet.address] = {
        ...(resolved[wallet.address] ?? { ensName: null, openSeaName: null }),
        profileSlug: wallet.user.slug,
        profileName: wallet.user.displayName,
        profileAvatarUrl: wallet.user.avatarUrl,
        profileLinked: true
      };
    });
  } catch {}

  return resolved;
}
