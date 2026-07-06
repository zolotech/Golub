import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { env, shouldWriteDatabase } from "@/lib/env";
import { signSessionToken, verifySessionToken } from "@/lib/jwt";
import { redis } from "@/lib/redis";
import type { AccessTier, SessionClaims, WalletNetwork } from "@/lib/types";

export const SESSION_COOKIE_NAME = "bear_bull_session";

function sessionKey(jti: string) {
  return `session:jti:${jti}`;
}

export async function createSession(wallet: string, tier: AccessTier, network: WalletNetwork = "EVM") {
  const normalizedWallet = network === "EVM" ? wallet.toLowerCase() : wallet;
  let userId = `wallet:${normalizedWallet}`;

  if (shouldWriteDatabase()) {
    try {
      const existingWallet = await db.wallet.findUnique({
        where: { network_address: { network, address: normalizedWallet } },
        select: { userId: true }
      });
      const user = existingWallet
        ? await db.user.update({
            where: { id: existingWallet.userId },
            data: { lastLoginAt: new Date() }
          })
        : await db.user.create({
            data: {
              lastLoginAt: new Date(),
              wallets: {
                create: {
                  network,
                  address: normalizedWallet,
                  isPrimary: true
                }
              }
            }
          });
      userId = user.id;
    } catch (error) {
      if (env.NODE_ENV === "production") {
        throw error;
      }
    }
  }

  const { token, jti, expiresAt } = await signSessionToken(normalizedWallet, tier, network, userId);

  if (shouldWriteDatabase()) {
    try {
      await db.session.create({
        data: {
          userId,
          jti,
          tier,
          expiresAt
        }
      });
    } catch (error) {
      if (env.NODE_ENV === "production") {
        throw error;
      }
    }
  }

  const ttlSeconds = Math.max(1, Math.floor((expiresAt.getTime() - Date.now()) / 1000));
  await redis.set(
    sessionKey(jti),
    JSON.stringify({
      userId,
      wallet: normalizedWallet,
      tier,
      network
    }),
    "EX",
    ttlSeconds
  );

  return { token, jti, expiresAt, userId };
}

export function setSessionCookie(response: NextResponse, token: string, expiresAt: Date) {
  response.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: token,
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: "strict",
    expires: expiresAt,
    path: "/"
  });
}

export async function revokeSession(token?: string) {
  if (!token) {
    return;
  }

  try {
    const claims = await verifySessionToken(token);
    await redis.del(sessionKey(claims.jti));
    if (shouldWriteDatabase()) {
      try {
        await db.session.updateMany({
          where: { jti: claims.jti, revokedAt: null },
          data: { revokedAt: new Date() }
        });
      } catch (error) {
        if (env.NODE_ENV === "production") {
          throw error;
        }
      }
    }
  } catch {
    // Ignore token parse errors on logout attempts.
  }
}

export async function getSessionFromToken(token?: string): Promise<SessionClaims | null> {
  if (!token) {
    return null;
  }

  let claims: SessionClaims;
  try {
    claims = await verifySessionToken(token);
  } catch {
    return null;
  }

  const state = await redis.get(sessionKey(claims.jti));
  if (!state) {
    return null;
  }

  try {
    const stored = JSON.parse(state) as Partial<Pick<SessionClaims, "wallet" | "tier" | "network">> & { userId?: string };
    if (
      stored.wallet !== claims.wallet ||
      stored.tier !== claims.tier ||
      (stored.network ?? "EVM") !== claims.network
    ) {
      return null;
    }

    if (stored.userId && !stored.userId.startsWith("wallet:")) {
      return { ...claims, sub: stored.userId, profileId: stored.userId };
    }
  } catch {
    return null;
  }

  return claims;
}

export async function requireSession(request: NextRequest): Promise<SessionClaims | null> {
  return getSessionFromToken(request.cookies.get(SESSION_COOKIE_NAME)?.value);
}
