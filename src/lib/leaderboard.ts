import { BEAR_BULL_CONTRACTS, type BearBullContract } from "@/lib/bear-bull";
import { env } from "@/lib/env";
import { getCollectionPoints } from "@/lib/points";
import { redis } from "@/lib/redis";

export const HOLDER_LEADERBOARD_CACHE_KEY = "leaderboard:bear-bull:v4";
const LEADERBOARD_CACHE_TTL_SECONDS = 60 * 15;
const MAX_OWNER_PAGES = 100;
const OWNER_REQUEST_BATCH_SIZE = 3;

type AlchemyTokenBalance = {
  balance?: string | number;
};

type AlchemyOwner = {
  ownerAddress?: string;
  tokenBalances?: AlchemyTokenBalance[];
};

type AlchemyOwnersResponse = {
  owners?: AlchemyOwner[];
  pageKey?: string;
};

export type LeaderboardCollectionScore = {
  owned: number;
  points: number;
};

export type LeaderboardEntry = {
  rank: number;
  collectionRanks: Record<BearBullContract["id"], number | null>;
  wallet: string;
  totalOwned: number;
  totalPoints: number;
  collections: Record<BearBullContract["id"], LeaderboardCollectionScore>;
};

export type HolderLeaderboard = {
  entries: LeaderboardEntry[];
  updatedAt: string;
  warning: string | null;
};

function emptyCollectionCounts(): Record<BearBullContract["id"], number> {
  return Object.fromEntries(BEAR_BULL_CONTRACTS.map((contract) => [contract.id, 0])) as Record<
    BearBullContract["id"],
    number
  >;
}

function normalizeOwnedBalance(value: string | number | undefined) {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
}

function isWalletAddress(value: string | undefined): value is string {
  return Boolean(value && /^0x[a-fA-F0-9]{40}$/.test(value) && !/^0x0{40}$/i.test(value));
}

async function getContractOwners(contract: BearBullContract) {
  const owners: AlchemyOwner[] = [];
  let pageKey: string | undefined;

  for (let page = 0; page < MAX_OWNER_PAGES; page += 1) {
    const apiBaseUrl =
      contract.chain === "base"
        ? "https://base-mainnet.g.alchemy.com/nft/v3"
        : env.ALCHEMY_NFT_API_BASE_URL;
    const url = new URL(`${apiBaseUrl}/${env.ALCHEMY_API_KEY}/getOwnersForContract`);
    url.searchParams.set("contractAddress", contract.address);
    url.searchParams.set("withTokenBalances", "true");
    if (pageKey) {
      url.searchParams.set("pageKey", pageKey);
    }

    const response = await fetch(url, {
      headers: { accept: "application/json" },
      cache: "no-store"
    });

    if (!response.ok) {
      throw new Error(`Alchemy returned ${response.status} for ${contract.name}`);
    }

    const data = (await response.json()) as AlchemyOwnersResponse;
    owners.push(...(data.owners ?? []));
    pageKey = data.pageKey;
    if (!pageKey) {
      break;
    }
  }

  return owners;
}

function buildEntries(holderCounts: Map<string, Record<BearBullContract["id"], number>>) {
  const entries = Array.from(holderCounts.entries())
    .map(([wallet, counts]) => {
      const collections = Object.fromEntries(
        BEAR_BULL_CONTRACTS.map((contract) => [
          contract.id,
          {
            owned: counts[contract.id],
            points: getCollectionPoints(contract.id, counts[contract.id])
          }
        ])
      ) as Record<BearBullContract["id"], LeaderboardCollectionScore>;
      const totalOwned = Object.values(collections).reduce((total, collection) => total + collection.owned, 0);
      const totalPoints = Object.values(collections).reduce((total, collection) => total + collection.points, 0);

      return {
        rank: 0,
        collectionRanks: Object.fromEntries(
          BEAR_BULL_CONTRACTS.map((contract) => [contract.id, null])
        ) as Record<BearBullContract["id"], number | null>,
        wallet,
        totalOwned,
        totalPoints,
        collections
      };
    })
    .filter((entry) => entry.totalOwned > 0)
    .sort(
      (left, right) =>
        right.totalPoints - left.totalPoints ||
        right.totalOwned - left.totalOwned ||
        left.wallet.localeCompare(right.wallet)
    );

  for (const contract of BEAR_BULL_CONTRACTS) {
    const ranked = entries
      .filter((entry) => entry.collections[contract.id].owned > 0)
      .sort(
        (left, right) =>
          right.collections[contract.id].owned - left.collections[contract.id].owned ||
          right.totalPoints - left.totalPoints ||
          left.wallet.localeCompare(right.wallet)
      );
    let previousOwned: number | null = null;
    let previousRank = 0;
    ranked.forEach((entry, index) => {
      const owned = entry.collections[contract.id].owned;
      const rank = previousOwned === owned ? previousRank : index + 1;
      entry.collectionRanks[contract.id] = rank;
      previousOwned = owned;
      previousRank = rank;
    });
  }

  entries.sort(
    (left, right) =>
      right.totalPoints - left.totalPoints ||
      right.totalOwned - left.totalOwned ||
      left.wallet.localeCompare(right.wallet)
  );
  let previousPoints: number | null = null;
  let previousRank = 0;
  return entries.map((entry, index) => {
    const rank = previousPoints === entry.totalPoints ? previousRank : index + 1;
    previousPoints = entry.totalPoints;
    previousRank = rank;
    return { ...entry, rank };
  });
}

export async function getHolderLeaderboard(): Promise<HolderLeaderboard> {
  const cached = await redis.get(HOLDER_LEADERBOARD_CACHE_KEY);
  if (cached) {
    try {
      return JSON.parse(cached) as HolderLeaderboard;
    } catch {
      await redis.del(HOLDER_LEADERBOARD_CACHE_KEY);
    }
  }

  const holderCounts = new Map<string, Record<BearBullContract["id"], number>>();
  const failedCollections: string[] = [];
  const results: Array<{ contract: BearBullContract; owners: AlchemyOwner[] }> = [];
  for (let index = 0; index < BEAR_BULL_CONTRACTS.length; index += OWNER_REQUEST_BATCH_SIZE) {
    const batch = BEAR_BULL_CONTRACTS.slice(index, index + OWNER_REQUEST_BATCH_SIZE);
    results.push(
      ...(await Promise.all(
        batch.map(async (contract) => {
          try {
            return { contract, owners: await getContractOwners(contract) };
          } catch {
            failedCollections.push(contract.name);
            return { contract, owners: [] };
          }
        })
      ))
    );
  }

  for (const { contract, owners } of results) {
    for (const owner of owners) {
      if (!isWalletAddress(owner.ownerAddress)) {
        continue;
      }

      const wallet = owner.ownerAddress.toLowerCase();
      const totalOwned = (owner.tokenBalances ?? []).reduce(
        (total, token) => total + normalizeOwnedBalance(token.balance),
        0
      );
      const counts = holderCounts.get(wallet) ?? emptyCollectionCounts();
      counts[contract.id] += totalOwned;
      holderCounts.set(wallet, counts);
    }
  }

  const leaderboard = {
    entries: buildEntries(holderCounts),
    updatedAt: new Date().toISOString(),
    warning:
      failedCollections.length > 0
        ? `Could not refresh ${failedCollections.join(", ")}; those holdings are temporarily missing from scores.`
        : null
  };

  if (!leaderboard.warning) {
    await redis.set(HOLDER_LEADERBOARD_CACHE_KEY, JSON.stringify(leaderboard), "EX", LEADERBOARD_CACHE_TTL_SECONDS);
  }

  return leaderboard;
}
