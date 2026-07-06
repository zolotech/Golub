ALTER TABLE "GameProgress"
ADD COLUMN "battlePoints" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "battleWins" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "battleLosses" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "lastBattleDay" TIMESTAMP(3);

CREATE TABLE "GameBattle" (
    "id" TEXT NOT NULL,
    "battleDay" TIMESTAMP(3) NOT NULL,
    "cardKey" TEXT NOT NULL,
    "cardName" TEXT NOT NULL,
    "cardCollection" TEXT NOT NULL,
    "cardPower" INTEGER NOT NULL,
    "abilityName" TEXT NOT NULL,
    "enemyId" TEXT NOT NULL,
    "enemyName" TEXT NOT NULL,
    "enemyPower" INTEGER NOT NULL,
    "didWin" BOOLEAN NOT NULL,
    "cardRoll" INTEGER NOT NULL,
    "enemyRoll" INTEGER NOT NULL,
    "damageDealt" INTEGER NOT NULL,
    "damageTaken" INTEGER NOT NULL,
    "xpReward" INTEGER NOT NULL,
    "leaderboardPoints" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" TEXT NOT NULL,
    CONSTRAINT "GameBattle_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "GameBattle_userId_battleDay_key" ON "GameBattle"("userId", "battleDay");
CREATE INDEX "GameBattle_battleDay_idx" ON "GameBattle"("battleDay");
CREATE INDEX "GameBattle_userId_createdAt_idx" ON "GameBattle"("userId", "createdAt");

ALTER TABLE "GameBattle"
ADD CONSTRAINT "GameBattle_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
