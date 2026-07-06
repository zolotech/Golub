import { db } from "@/lib/db";

export const BOUREY_GAME_ID = "bourey-bounce";
const MAX_RUN_MILLISECONDS = 30 * 60 * 1000;

export type BoureyScoreInput = {
  score: number;
  distance: number;
  poop: number;
  gateways: number;
};

export type BoureyLeaderboardEntry = BoureyScoreInput & {
  rank: number;
  profileId: string;
  profilePath: string;
  displayName: string | null;
  avatarUrl: string | null;
};

function assertWholeNumber(value: number, label: string) {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error(`${label} is invalid.`);
}

export function validateBoureyScore(startedAt: Date, finishedAt: Date, input: BoureyScoreInput) {
  assertWholeNumber(input.score, "Score");
  assertWholeNumber(input.distance, "Distance");
  assertWholeNumber(input.poop, "POOP count");
  assertWholeNumber(input.gateways, "Gateway count");
  const durationMs = finishedAt.getTime() - startedAt.getTime();
  if (durationMs < 350 || durationMs > MAX_RUN_MILLISECONDS) throw new Error("Run duration is invalid.");
  const durationSeconds = durationMs / 1000;
  const maximumDistance = Math.ceil(durationSeconds * 42 + 40);
  const maximumGateways = Math.floor(durationSeconds / 1.05) + 3;
  if (input.distance > maximumDistance) throw new Error("Distance exceeded the verified run limit.");
  if (input.gateways > maximumGateways) throw new Error("Gateway count exceeded the verified run limit.");
  if (input.poop > input.gateways + 1) throw new Error("Collectible count is inconsistent with the run.");
  const expectedScore = input.distance + input.gateways * 75 + input.poop * 25;
  if (input.score !== expectedScore) throw new Error("Score does not match the verified game formula.");
  return { durationMs, expectedScore };
}

export async function startBoureyRun(profileId: string) {
  const run = await db.arcadeRun.create({ data: { userId: profileId, game: BOUREY_GAME_ID } });
  return { runId: run.id, startedAt: run.startedAt.toISOString() };
}

export async function finishBoureyRun(profileId: string, runId: string, input: BoureyScoreInput) {
  const finishedAt = new Date();
  const run = await db.arcadeRun.findFirst({ where: { id: runId, userId: profileId, game: BOUREY_GAME_ID, finishedAt: null } });
  if (!run) throw new Error("This run is unavailable or has already been submitted.");
  validateBoureyScore(run.startedAt, finishedAt, input);

  const result = await db.$transaction(async (transaction) => {
    const completed = await transaction.arcadeRun.updateMany({
      where: { id: run.id, userId: profileId, finishedAt: null },
      data: { ...input, finishedAt }
    });
    if (!completed.count) throw new Error("This run has already been submitted.");
    const existing = await transaction.arcadeBest.findUnique({ where: { userId_game: { userId: profileId, game: BOUREY_GAME_ID } } });
    if (!existing) {
      const best = await transaction.arcadeBest.create({ data: { userId: profileId, game: BOUREY_GAME_ID, ...input } });
      return { best, newBest: true };
    }
    if (input.score > existing.score) {
      const best = await transaction.arcadeBest.update({ where: { id: existing.id }, data: input });
      return { best, newBest: true };
    }
    return { best: existing, newBest: false };
  });

  return { accepted: true, newBest: result.newBest, bestScore: result.best.score };
}

export async function getBoureyLeaderboard(profileId?: string, limit = 10) {
  const [bestScores, currentBest] = await Promise.all([
    db.arcadeBest.findMany({
      where: { game: BOUREY_GAME_ID },
      orderBy: [{ score: "desc" }, { updatedAt: "asc" }, { id: "asc" }],
      take: limit,
      select: {
        score: true, distance: true, poop: true, gateways: true, userId: true,
        user: {
          select: {
            slug: true, displayName: true, avatarUrl: true,
            wallets: { take: 1, orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }], select: { address: true } }
          }
        }
      }
    }),
    profileId ? db.arcadeBest.findUnique({ where: { userId_game: { userId: profileId, game: BOUREY_GAME_ID } } }) : null
  ]);
  const entries: BoureyLeaderboardEntry[] = bestScores.map((entry, index) => ({
    rank: index + 1,
    profileId: entry.userId,
    profilePath: entry.user.slug ?? entry.user.wallets[0]?.address ?? entry.userId,
    displayName: entry.user.displayName,
    avatarUrl: entry.user.avatarUrl,
    score: entry.score,
    distance: entry.distance,
    poop: entry.poop,
    gateways: entry.gateways
  }));
  const current = currentBest ? {
    rank: await db.arcadeBest.count({ where: { game: BOUREY_GAME_ID, score: { gt: currentBest.score } } }) + 1,
    score: currentBest.score,
    distance: currentBest.distance,
    poop: currentBest.poop,
    gateways: currentBest.gateways
  } : null;
  return { entries, current };
}
