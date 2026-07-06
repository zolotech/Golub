import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isAdminWallet, requireAdminSession } from "@/lib/admin";
import { writeAuditLog } from "@/lib/audit";
import { db } from "@/lib/db";
import { shouldWriteDatabase } from "@/lib/env";
import { GAME_LEADERBOARD_CACHE_KEY } from "@/lib/game-cache";
import { checkRateLimit } from "@/lib/rate-limit";
import { redis } from "@/lib/redis";
import { getClientIp, isSameOrigin } from "@/lib/security";

const idSchema = z.string().min(1).max(64);

type RouteContext = { params: Promise<{ userId: string }> };

export async function DELETE(request: NextRequest, { params }: RouteContext) {
  if (!isSameOrigin(request.headers.get("origin"))) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  const admin = await requireAdminSession(request);
  if (!admin) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!shouldWriteDatabase()) return NextResponse.json({ error: "Database writes are disabled." }, { status: 503 });

  const ip = getClientIp(request.headers.get("x-forwarded-for"), request.headers.get("x-real-ip"));
  if (!(await checkRateLimit(`admin-delete-user:${admin.profileId}:${ip ?? "unknown"}`)).allowed) {
    return NextResponse.json({ error: "Too many admin actions." }, { status: 429 });
  }

  try {
    const userId = idSchema.parse((await params).userId);
    if (userId === admin.profileId) return NextResponse.json({ error: "The admin profile cannot delete itself." }, { status: 400 });
    const target = await db.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        slug: true,
        displayName: true,
        wallets: { select: { address: true, network: true } },
        sessions: { where: { revokedAt: null }, select: { jti: true } }
      }
    });
    if (!target) return NextResponse.json({ error: "Account not found." }, { status: 404 });
    if (target.wallets.some((wallet) => wallet.network === "EVM" && isAdminWallet(wallet.address))) {
      return NextResponse.json({ error: "The admin profile cannot be removed." }, { status: 400 });
    }

    await db.user.delete({ where: { id: target.id } });
    await Promise.allSettled([
      ...target.sessions.map((session) => redis.del(`session:jti:${session.jti}`)),
      redis.del(GAME_LEADERBOARD_CACHE_KEY)
    ]);
    await writeAuditLog({
      event: "admin_user_deleted",
      wallet: admin.wallet,
      ip,
      userAgent: request.headers.get("user-agent"),
      metadata: {
        targetUserId: target.id,
        targetName: target.displayName ?? target.slug ?? "Unnamed account",
        removedWallets: target.wallets.map((wallet) => `${wallet.network}:${wallet.address}`)
      }
    });
    return NextResponse.json({ ok: true, userId: target.id });
  } catch (error) {
    await writeAuditLog({
      event: "admin_user_delete_failed",
      wallet: admin.wallet,
      ip,
      userAgent: request.headers.get("user-agent"),
      metadata: { reason: error instanceof Error ? error.message : "Unknown error" }
    });
    return NextResponse.json({ error: "Account removal failed." }, { status: 500 });
  }
}
