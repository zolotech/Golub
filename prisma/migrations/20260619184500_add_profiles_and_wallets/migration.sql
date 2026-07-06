CREATE TYPE "WalletNetwork" AS ENUM ('EVM', 'SOLANA');

ALTER TABLE "User"
ADD COLUMN "slug" TEXT,
ADD COLUMN "displayName" TEXT,
ADD COLUMN "bio" TEXT,
ADD COLUMN "xHandle" TEXT,
ADD COLUMN "discordUsername" TEXT,
ADD COLUMN "avatarUrl" TEXT,
ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

CREATE TABLE "Wallet" (
    "id" TEXT NOT NULL,
    "network" "WalletNetwork" NOT NULL,
    "address" TEXT NOT NULL,
    "label" TEXT,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "verifiedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" TEXT NOT NULL,
    CONSTRAINT "Wallet_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ProfileLink" (
    "id" TEXT NOT NULL,
    "label" TEXT,
    "url" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" TEXT NOT NULL,
    CONSTRAINT "ProfileLink_pkey" PRIMARY KEY ("id")
);

INSERT INTO "Wallet" ("id", "network", "address", "isPrimary", "verifiedAt", "createdAt", "userId")
SELECT "id" || '_wallet', 'EVM'::"WalletNetwork", LOWER("wallet"), true, COALESCE("lastLoginAt", "createdAt"), "createdAt", "id"
FROM "User";

DROP INDEX "User_wallet_key";
ALTER TABLE "User" DROP COLUMN "wallet";

CREATE UNIQUE INDEX "User_slug_key" ON "User"("slug");
CREATE UNIQUE INDEX "Wallet_network_address_key" ON "Wallet"("network", "address");
CREATE INDEX "Wallet_userId_idx" ON "Wallet"("userId");
CREATE INDEX "ProfileLink_userId_sortOrder_idx" ON "ProfileLink"("userId", "sortOrder");

ALTER TABLE "Wallet"
ADD CONSTRAINT "Wallet_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ProfileLink"
ADD CONSTRAINT "ProfileLink_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
