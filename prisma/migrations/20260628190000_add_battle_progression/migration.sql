ALTER TABLE "GameProgress"
ADD COLUMN "battlePointsEarned" INTEGER NOT NULL DEFAULT 0;

UPDATE "GameProgress"
SET "battlePointsEarned" = "battlePoints";

ALTER TABLE "GameBattle"
ADD COLUMN "difficulty" TEXT NOT NULL DEFAULT 'VETERAN',
ADD COLUMN "masteryXpReward" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "BattleCardMastery" (
    "id" TEXT NOT NULL,
    "cardKey" TEXT NOT NULL,
    "xp" INTEGER NOT NULL DEFAULT 0,
    "battles" INTEGER NOT NULL DEFAULT 0,
    "wins" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "userId" TEXT NOT NULL,
    CONSTRAINT "BattleCardMastery_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "BattlePurchase" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "itemName" TEXT NOT NULL,
    "cost" INTEGER NOT NULL,
    "cardKey" TEXT,
    "masteryXp" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" TEXT NOT NULL,
    CONSTRAINT "BattlePurchase_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "BattleCardMastery_userId_cardKey_key" ON "BattleCardMastery"("userId", "cardKey");
CREATE INDEX "BattleCardMastery_userId_xp_idx" ON "BattleCardMastery"("userId", "xp");
CREATE INDEX "BattlePurchase_userId_createdAt_idx" ON "BattlePurchase"("userId", "createdAt");

ALTER TABLE "BattleCardMastery"
ADD CONSTRAINT "BattleCardMastery_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "BattlePurchase"
ADD CONSTRAINT "BattlePurchase_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
