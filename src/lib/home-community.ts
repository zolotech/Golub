import { db } from "@/lib/db";
import { GAME_LEADERBOARD_CACHE_KEY } from "@/lib/game-cache";
import type { GameLeaderboardEntry } from "@/lib/holder-game";
import { HOLDER_LEADERBOARD_CACHE_KEY, type HolderLeaderboard } from "@/lib/leaderboard";
import { redis } from "@/lib/redis";

const HOMEPAGE_DATA_TIMEOUT_MS = 2_500;

export type HomeHolderLeader = {
  rank: number;
  wallet: string;
  totalOwned: number;
  totalPoints: number;
  displayName: string | null;
  avatarUrl: string | null;
  profilePath: string | null;
};

export type HomePublicProfile = {
  id: string;
  path: string;
  displayName: string;
  bio: string | null;
  avatarUrl: string | null;
  walletCount: number;
  xp: number;
  streak: number;
  battles: number;
};

export type HomeCommunityHighlights = {
  gameLeaders: GameLeaderboardEntry[];
  holderLeaders: HomeHolderLeader[];
  profiles: HomePublicProfile[];
  totals: {
    collectors: number;
    linkedWallets: number;
    battles: number;
    dailyClaims: number;
  };
};

function shuffled<T>(items: T[]) {
  return [...items].sort(() => Math.random() - 0.5);
}

async function getHolderLeaders(): Promise<HomeHolderLeader[]> {
  const cached = await redis.get(HOLDER_LEADERBOARD_CACHE_KEY);
  if (!cached) return [];
  const leaderboard = JSON.parse(cached) as HolderLeaderboard;
  const entries = leaderboard.entries.slice(0, 5);
  if (!entries.length) return [];

  const wallets = await db.wallet.findMany({
    where: {
      network: "EVM",
      OR: entries.map((entry) => ({ address: { equals: entry.wallet, mode: "insensitive" as const } }))
    },
    select: {
      address: true,
      user: { select: { slug: true, displayName: true, avatarUrl: true } }
    }
  });
  const profiles = new Map(wallets.map((wallet) => [wallet.address.toLowerCase(), wallet.user]));

  return entries.map((entry) => {
    const profile = profiles.get(entry.wallet.toLowerCase());
    return {
      rank: entry.rank,
      wallet: entry.wallet,
      totalOwned: entry.totalOwned,
      totalPoints: entry.totalPoints,
      displayName: profile?.displayName ?? null,
      avatarUrl: profile?.avatarUrl ?? null,
      profilePath: profile ? profile.slug ?? entry.wallet : null
    };
  });
}

async function getCachedGameLeaders() {
  const cached = await redis.get(GAME_LEADERBOARD_CACHE_KEY);
  if (!cached) return [];
  return (JSON.parse(cached) as GameLeaderboardEntry[]).slice(0, 5);
}

async function withinHomepageBudget<T>(task: Promise<T>, fallback: T) {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      task.catch(() => fallback),
      new Promise<T>((resolve) => {
        timeout = setTimeout(() => resolve(fallback), HOMEPAGE_DATA_TIMEOUT_MS);
      })
    ]);
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

async function getPublicProfiles(): Promise<HomePublicProfile[]> {
  const profiles = await db.user.findMany({
    where: { wallets: { some: {} } },
    orderBy: { updatedAt: "desc" },
    take: 48,
    select: {
      id: true,
      slug: true,
      displayName: true,
      bio: true,
      avatarUrl: true,
      wallets: {
        orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
        select: { address: true }
      },
      gameProgress: {
        select: {
          xp: true,
          currentStreak: true,
          battleWins: true,
          battleLosses: true
        }
      }
    }
  });

  return shuffled(profiles)
    .flatMap((profile) => {
      const path = profile.slug ?? profile.wallets[0]?.address;
      if (!path) return [];
      const progress = profile.gameProgress;
      return [{
        id: profile.id,
        path,
        displayName: profile.displayName || profile.slug || "Bear & Bull collector",
        bio: profile.bio,
        avatarUrl: profile.avatarUrl,
        walletCount: profile.wallets.length,
        xp: progress?.xp ?? 0,
        streak: progress?.currentStreak ?? 0,
        battles: (progress?.battleWins ?? 0) + (progress?.battleLosses ?? 0)
      }];
    })
    .slice(0, 4);
}

async function getCommunityTotals() {
  const [collectors, linkedWallets, battles, dailyClaims] = await Promise.all([
    db.user.count({ where: { wallets: { some: {} } } }),
    db.wallet.count(),
    db.gameBattle.count(),
    db.gameClaim.count()
  ]);
  return { collectors, linkedWallets, battles, dailyClaims };
}

export async function getHomeCommunityHighlights(): Promise<HomeCommunityHighlights> {
  const emptyTotals = { collectors: 0, linkedWallets: 0, battles: 0, dailyClaims: 0 };
  const [gameLeaders, holderLeaders, profiles, totals] = await Promise.all([
    withinHomepageBudget(getCachedGameLeaders(), []),
    withinHomepageBudget(getHolderLeaders(), []),
    withinHomepageBudget(getPublicProfiles(), []),
    withinHomepageBudget(getCommunityTotals(), emptyTotals)
  ]);

  return {
    gameLeaders,
    holderLeaders,
    profiles,
    totals
  };
}
