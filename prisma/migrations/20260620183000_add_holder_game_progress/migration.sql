CREATE TABLE "GameProgress" (
    "id" TEXT NOT NULL,
    "xp" INTEGER NOT NULL DEFAULT 0,
    "currentStreak" INTEGER NOT NULL DEFAULT 0,
    "longestStreak" INTEGER NOT NULL DEFAULT 0,
    "totalClaims" INTEGER NOT NULL DEFAULT 0,
    "lastClaimDay" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "userId" TEXT NOT NULL,
    CONSTRAINT "GameProgress_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "GameClaim" (
    "id" TEXT NOT NULL,
    "claimDay" TIMESTAMP(3) NOT NULL,
    "rewardXp" INTEGER NOT NULL,
    "streak" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" TEXT NOT NULL,
    CONSTRAINT "GameClaim_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "GameProgress_userId_key" ON "GameProgress"("userId");
CREATE UNIQUE INDEX "GameClaim_userId_claimDay_key" ON "GameClaim"("userId", "claimDay");
CREATE INDEX "GameClaim_claimDay_idx" ON "GameClaim"("claimDay");

ALTER TABLE "GameProgress"
ADD CONSTRAINT "GameProgress_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "GameClaim"
ADD CONSTRAINT "GameClaim_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
