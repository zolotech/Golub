CREATE TABLE "ArcadeRun" (
    "id" TEXT NOT NULL,
    "game" TEXT NOT NULL,
    "score" INTEGER,
    "distance" INTEGER,
    "poop" INTEGER,
    "gateways" INTEGER,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "userId" TEXT NOT NULL,
    CONSTRAINT "ArcadeRun_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ArcadeBest" (
    "id" TEXT NOT NULL,
    "game" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    "distance" INTEGER NOT NULL,
    "poop" INTEGER NOT NULL,
    "gateways" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "userId" TEXT NOT NULL,
    CONSTRAINT "ArcadeBest_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ArcadeRun_userId_game_startedAt_idx" ON "ArcadeRun"("userId", "game", "startedAt");
CREATE INDEX "ArcadeRun_game_finishedAt_idx" ON "ArcadeRun"("game", "finishedAt");
CREATE UNIQUE INDEX "ArcadeBest_userId_game_key" ON "ArcadeBest"("userId", "game");
CREATE INDEX "ArcadeBest_game_score_idx" ON "ArcadeBest"("game", "score");

ALTER TABLE "ArcadeRun"
ADD CONSTRAINT "ArcadeRun_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ArcadeBest"
ADD CONSTRAINT "ArcadeBest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
