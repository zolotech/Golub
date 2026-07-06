import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import {
  getPoopManBaseScore,
  getPoopManCompletionBonus,
  getPoopManLevel,
  POOP_MAN_GAME_ID,
  POOP_MAN_LIVES
} from "@/lib/poop-man-config";

const MAX_RUN_MILLISECONDS = 30 * 60 * 1000;

export type PoopManScoreInput = {
  score: number;
  poop: number;
  sheesh: number;
  keys: number;
  lives: number;
  level: number;
  durationMs: number;
  enemiesDefeated: number;
  bourishBonus: number;
  boogerBombs: number;
  skin: string;
  completed: boolean;
};

export type PoopManLeaderboardEntry = PoopManScoreInput & {
  rank: number;
  profileId: string;
  profilePath: string;
  displayName: string | null;
  avatarUrl: string | null;
};

function assertWholeNumber(value: number, label: string) {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error(`${label} is invalid.`);
}

function toMetrics(input: PoopManScoreInput): Prisma.InputJsonObject {
  return {
    sheesh: input.sheesh,
    keys: input.keys,
    lives: input.lives,
    level: input.level,
    durationMs: input.durationMs,
    enemiesDefeated: input.enemiesDefeated,
    bourishBonus: input.bourishBonus,
    boogerBombs: input.boogerBombs,
    skin: input.skin,
    completed: input.completed
  };
}

function fromMetrics(score: number, poop: number, metrics: Prisma.JsonValue | null): PoopManScoreInput {
  const value = metrics && typeof metrics === "object" && !Array.isArray(metrics) ? metrics as Prisma.JsonObject : {};
  return {
    score,
    poop,
    sheesh: Number(value.sheesh ?? 0),
    keys: Number(value.keys ?? 0),
    lives: Number(value.lives ?? 0),
    level: Number(value.level ?? 1),
    durationMs: Number(value.durationMs ?? 0),
    enemiesDefeated: Number(value.enemiesDefeated ?? 0),
    bourishBonus: Number(value.bourishBonus ?? 0),
    boogerBombs: Number(value.boogerBombs ?? 0),
    skin: typeof value.skin === "string" ? value.skin : "bourey",
    completed: value.completed === true
  };
}

export function validatePoopManScore(startedAt: Date, finishedAt: Date, input: PoopManScoreInput) {
  assertWholeNumber(input.score, "Score");
  assertWholeNumber(input.poop, "POOP count");
  assertWholeNumber(input.sheesh, "SHEESH count");
  assertWholeNumber(input.keys, "Key count");
  assertWholeNumber(input.lives, "Lives");
  assertWholeNumber(input.level, "Level");
  assertWholeNumber(input.durationMs, "Duration");
  assertWholeNumber(input.enemiesDefeated, "Enemy count");
  assertWholeNumber(input.bourishBonus, "Bourish bonus");
  assertWholeNumber(input.boogerBombs, "Booger Bomb count");
  if (!/^[a-z-]{2,24}$/.test(input.skin)) throw new Error("Character skin is invalid.");
  const level = getPoopManLevel(input.level);
  const serverDuration = finishedAt.getTime() - startedAt.getTime();
  if (serverDuration < 1_000 || serverDuration > MAX_RUN_MILLISECONDS) throw new Error("Run duration is invalid.");
  if (Math.abs(serverDuration - input.durationMs) > Math.max(5_000, serverDuration * 0.3)) throw new Error("Run timer did not match the verified session.");
  if (input.poop > level.poopTotal || input.sheesh > level.sheeshTotal || input.keys > level.keyTotal) throw new Error("Collectible count exceeded this maze.");
  if (input.boogerBombs > level.boogerTotal || input.lives > POOP_MAN_LIVES) throw new Error("Run state is invalid.");
  if (input.completed && (input.poop !== level.poopTotal || input.keys !== level.keyTotal || input.lives < 1)) throw new Error("Completed maze state is invalid.");
  if (!input.completed && input.lives !== 0) throw new Error("An unfinished run must end after the final life.");
  if (input.enemiesDefeated > Math.floor(serverDuration / 2_000) + level.enemies.length + input.boogerBombs * level.enemies.length) throw new Error("Enemy count exceeded the verified run limit.");
  const baseScore = getPoopManBaseScore(input);
  if (input.bourishBonus > baseScore) throw new Error("Bourish bonus exceeded collected points.");
  const expectedScore = baseScore + input.bourishBonus + (input.completed ? getPoopManCompletionBonus(input.durationMs, input.lives, input.level) : 0);
  if (input.score !== expectedScore) throw new Error("Score does not match the verified maze formula.");
  return { durationMs: serverDuration, expectedScore };
}

export async function startPoopManRun(profileId: string, level: number) {
  getPoopManLevel(level);
  const run = await db.arcadeRun.create({ data: { userId: profileId, game: POOP_MAN_GAME_ID, metrics: { level } } });
  return { runId: run.id, startedAt: run.startedAt.toISOString() };
}

export async function finishPoopManRun(profileId: string, runId: string, input: PoopManScoreInput) {
  const finishedAt = new Date();
  const run = await db.arcadeRun.findFirst({ where: { id: runId, userId: profileId, game: POOP_MAN_GAME_ID, finishedAt: null } });
  if (!run) throw new Error("This run is unavailable or has already been submitted.");
  const startedMetrics = run.metrics && typeof run.metrics === "object" && !Array.isArray(run.metrics) ? run.metrics as Prisma.JsonObject : {};
  if (Number(startedMetrics.level ?? 1) !== input.level) throw new Error("Run level did not match the verified session.");
  validatePoopManScore(run.startedAt, finishedAt, input);
  const metrics = toMetrics(input);

  const result = await db.$transaction(async (transaction) => {
    const completed = await transaction.arcadeRun.updateMany({
      where: { id: run.id, userId: profileId, finishedAt: null },
      data: { score: input.score, distance: input.durationMs, poop: input.poop, gateways: input.keys, metrics, finishedAt }
    });
    if (!completed.count) throw new Error("This run has already been submitted.");
    const existing = await transaction.arcadeBest.findUnique({ where: { userId_game: { userId: profileId, game: POOP_MAN_GAME_ID } } });
    if (!existing) {
      const best = await transaction.arcadeBest.create({
        data: { userId: profileId, game: POOP_MAN_GAME_ID, score: input.score, distance: input.durationMs, poop: input.poop, gateways: input.keys, metrics }
      });
      return { best, newBest: true };
    }
    if (input.score > existing.score) {
      const best = await transaction.arcadeBest.update({
        where: { id: existing.id },
        data: { score: input.score, distance: input.durationMs, poop: input.poop, gateways: input.keys, metrics }
      });
      return { best, newBest: true };
    }
    return { best: existing, newBest: false };
  });

  return { accepted: true, newBest: result.newBest, bestScore: result.best.score };
}

export async function getPoopManLeaderboard(profileId?: string, limit = 10) {
  const [bestScores, currentBest] = await Promise.all([
    db.arcadeBest.findMany({
      where: { game: POOP_MAN_GAME_ID },
      orderBy: [{ score: "desc" }, { updatedAt: "asc" }, { id: "asc" }],
      take: limit,
      select: {
        score: true, poop: true, metrics: true, userId: true,
        user: {
          select: {
            slug: true, displayName: true, avatarUrl: true,
            wallets: { take: 1, orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }], select: { address: true } }
          }
        }
      }
    }),
    profileId ? db.arcadeBest.findUnique({ where: { userId_game: { userId: profileId, game: POOP_MAN_GAME_ID } } }) : null
  ]);
  const entries: PoopManLeaderboardEntry[] = bestScores.map((entry, index) => ({
    rank: index + 1,
    profileId: entry.userId,
    profilePath: entry.user.slug ?? entry.user.wallets[0]?.address ?? entry.userId,
    displayName: entry.user.displayName,
    avatarUrl: entry.user.avatarUrl,
    ...fromMetrics(entry.score, entry.poop, entry.metrics)
  }));
  const current = currentBest ? {
    rank: await db.arcadeBest.count({ where: { game: POOP_MAN_GAME_ID, score: { gt: currentBest.score } } }) + 1,
    ...fromMetrics(currentBest.score, currentBest.poop, currentBest.metrics)
  } : null;
  return { entries, current };
}
