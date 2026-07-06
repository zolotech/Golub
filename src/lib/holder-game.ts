import { db } from "@/lib/db";
import { shouldWriteDatabase } from "@/lib/env";
import { GAME_LEADERBOARD_CACHE_KEY } from "@/lib/game-cache";
import { getProfileDashboardData, type ProfileDashboardData } from "@/lib/profile-summary";
import { redis } from "@/lib/redis";
import type { WalletNetwork } from "@/lib/types";
import projectConfig from "../../project.config";

const GAME_LEADERBOARD_TTL_SECONDS = 60 * 10;

export type GameBadge = {
  id: string;
  name: string;
  description: string;
  unlocked: boolean;
  imageUrl: string;
};

export type HolderGameProfile = {
  profileId: string;
  powerScore: number;
  rankName: string;
  nftPower: number;
  holderDaysBonus: number;
  nftsHeld: number;
  holderDays: number;
  heldSince: string | null;
  xp: number;
  streak: number;
  longestStreak: number;
  totalClaims: number;
  canClaim: boolean;
  persistenceEnabled: boolean;
  badges: GameBadge[];
};

export type GameLeaderboardEntry = {
  profileId: string;
  slug: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  profilePath: string;
  powerScore: number;
  rank: number;
  rankName: string;
  nftsHeld: number;
  streak: number;
};

type FallbackWallet = { network: WalletNetwork; address: string };

function utcDay(value = new Date()) {
  return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));
}

function isSameUtcDay(left: Date | null, right = new Date()) {
  return Boolean(left && utcDay(left).getTime() === utcDay(right).getTime());
}

function rankName(powerScore: number) {
  return [...projectConfig.games.ranks]
    .sort((left, right) => right.minimumPower - left.minimumPower)
    .find((rank) => powerScore >= rank.minimumPower)?.name ?? projectConfig.games.ranks[0]?.name ?? "Golubiro Holder";
}

function gameBadges(nftsHeld: number, holderDays: number, streak: number, totalClaims: number) {
  const ownership = projectConfig.games.ownershipMilestones.map((count) => ({
    id: `hold-${count}`,
    name: count === 1 ? "First Feather" : `${count} Golubiro Club`,
    description: `Hold at least ${count} Golubiro NFT${count === 1 ? "" : "s"}.`,
    unlocked: nftsHeld >= count,
    imageUrl: projectConfig.logos.mark
  }));
  const loyalty = projectConfig.games.holderDayMilestones.map((days) => ({
    id: `hold-${days}-days`,
    name: `${days}-Day Detective`,
    description: `Hold Golubiro continuously for at least ${days} days.`,
    unlocked: holderDays >= days,
    imageUrl: projectConfig.logos.mark
  }));
  return [
    ...ownership,
    ...loyalty,
    {
      id: "streak-seven",
      name: "Seven-Day Stakeout",
      description: "Reach a seven-day daily XP streak.",
      unlocked: streak >= 7,
      imageUrl: projectConfig.logos.mark
    },
    {
      id: "claims-thirty",
      name: "Regular Informant",
      description: "Complete 30 daily XP claims.",
      unlocked: totalClaims >= 30,
      imageUrl: projectConfig.logos.mark
    }
  ];
}

export async function getHolderGameProfile(
  profileId: string,
  dashboardData?: ProfileDashboardData,
  fallbackWallet?: FallbackWallet
): Promise<HolderGameProfile> {
  const persistenceEnabled = shouldWriteDatabase();
  const [dashboard, progress] = await Promise.all([
    dashboardData ?? getProfileDashboardData(profileId, fallbackWallet),
    persistenceEnabled
      ? db.gameProgress.findUnique({ where: { userId: profileId } }).catch(() => null)
      : Promise.resolve(null)
  ]);
  const nftsHeld = dashboard.summary.totalHeld;
  const holderDays = dashboard.summary.holderDays;
  const nftPower = dashboard.summary.totalPoints;
  const holderDaysBonus = Math.min(holderDays, projectConfig.games.holderDayPowerCap);
  const xp = progress?.xp ?? 0;
  const streak = progress?.currentStreak ?? 0;
  const totalClaims = progress?.totalClaims ?? 0;
  const powerScore = nftPower + holderDaysBonus + xp;

  return {
    profileId,
    powerScore,
    rankName: rankName(powerScore),
    nftPower,
    holderDaysBonus,
    nftsHeld,
    holderDays,
    heldSince: dashboard.summary.heldSince,
    xp,
    streak,
    longestStreak: progress?.longestStreak ?? 0,
    totalClaims,
    canClaim: persistenceEnabled && !isSameUtcDay(progress?.lastClaimDay ?? null),
    persistenceEnabled,
    badges: gameBadges(nftsHeld, holderDays, streak, totalClaims)
  };
}

export async function claimDailyXp(profileId: string) {
  if (!projectConfig.games.gameHubEnabled) throw new Error("The Game Hub is disabled.");
  if (!shouldWriteDatabase()) throw new Error("Daily XP needs the Golubiro database to be enabled.");
  const claimDay = utcDay();
  try {
    const result = await db.$transaction(async (transaction) => {
      const progress = await transaction.gameProgress.findUnique({ where: { userId: profileId } });
      const previousDay = progress?.lastClaimDay ? utcDay(progress.lastClaimDay) : null;
      const dayDifference = previousDay ? Math.round((claimDay.getTime() - previousDay.getTime()) / 86_400_000) : null;
      const streak = dayDifference === 1 ? (progress?.currentStreak ?? 0) + 1 : 1;
      const rewardXp = projectConfig.rewards.dailyClaimBaseXp
        + Math.min(streak, projectConfig.rewards.dailyClaimStreakCap) * projectConfig.rewards.dailyClaimStreakXp;
      await transaction.gameClaim.create({ data: { userId: profileId, claimDay, rewardXp, streak } });
      const updated = await transaction.gameProgress.upsert({
        where: { userId: profileId },
        create: { userId: profileId, xp: rewardXp, currentStreak: streak, longestStreak: streak, totalClaims: 1, lastClaimDay: claimDay },
        update: {
          xp: { increment: rewardXp },
          currentStreak: streak,
          longestStreak: Math.max(progress?.longestStreak ?? 0, streak),
          totalClaims: { increment: 1 },
          lastClaimDay: claimDay
        }
      });
      return { claimed: true, rewardXp, streak, totalXp: updated.xp };
    });
    await redis.del(GAME_LEADERBOARD_CACHE_KEY);
    return result;
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
      const progress = await db.gameProgress.findUnique({ where: { userId: profileId } });
      return { claimed: false, rewardXp: 0, streak: progress?.currentStreak ?? 0, totalXp: progress?.xp ?? 0 };
    }
    throw error;
  }
}

export async function getGameLeaderboard(limit = 25): Promise<GameLeaderboardEntry[]> {
  if (!shouldWriteDatabase()) return [];
  const cached = await redis.get(GAME_LEADERBOARD_CACHE_KEY).catch(() => null);
  if (cached) return (JSON.parse(cached) as GameLeaderboardEntry[]).slice(0, limit);
  const users = await db.user.findMany({
    where: { wallets: { some: {} } },
    take: 100,
    select: {
      id: true,
      slug: true,
      displayName: true,
      avatarUrl: true,
      wallets: { take: 1, orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }], select: { address: true } }
    }
  }).catch(() => []);
  const scored: Omit<GameLeaderboardEntry, "rank">[] = [];
  for (let index = 0; index < users.length; index += 3) {
    const results = await Promise.allSettled(users.slice(index, index + 3).map(async (user) => ({
      user,
      game: await getHolderGameProfile(user.id)
    })));
    results.forEach((result) => {
      if (result.status !== "fulfilled") return;
      scored.push({
        profileId: result.value.user.id,
        slug: result.value.user.slug,
        displayName: result.value.user.displayName,
        avatarUrl: result.value.user.avatarUrl,
        profilePath: result.value.user.slug ?? result.value.user.wallets[0]?.address ?? result.value.user.id,
        powerScore: result.value.game.powerScore,
        rankName: result.value.game.rankName,
        nftsHeld: result.value.game.nftsHeld,
        streak: result.value.game.streak
      });
    });
  }
  const entries = scored
    .sort((left, right) => right.powerScore - left.powerScore || left.profileId.localeCompare(right.profileId))
    .map((entry, index) => ({ ...entry, rank: index + 1 }));
  await redis.set(GAME_LEADERBOARD_CACHE_KEY, JSON.stringify(entries), "EX", GAME_LEADERBOARD_TTL_SECONDS).catch(() => undefined);
  return entries.slice(0, limit);
}
