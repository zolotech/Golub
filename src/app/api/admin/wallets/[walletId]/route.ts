import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isAdminWallet, requireAdminSession } from "@/lib/admin";
import { writeAuditLog } from "@/lib/audit";
import { db } from "@/lib/db";
import { shouldWriteDatabase } from "@/lib/env";
import { checkRateLimit } from "@/lib/rate-limit";
import { redis } from "@/lib/redis";
import { getClientIp, isSameOrigin } from "@/lib/security";

const idSchema = z.string().min(1).max(64);

type RouteContext = { params: Promise<{ walletId: string }> };

export async function DELETE(request: NextRequest, { params }: RouteContext) {
  if (!isSameOrigin(request.headers.get("origin"))) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  const admin = await requireAdminSession(request);
  if (!admin) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!shouldWriteDatabase()) return NextResponse.json({ error: "Database writes are disabled." }, { status: 503 });

  const ip = getClientIp(request.headers.get("x-forwarded-for"), request.headers.get("x-real-ip"));
  if (!(await checkRateLimit(`admin-delete-wallet:${admin.profileId}:${ip ?? "unknown"}`)).allowed) {
    return NextResponse.json({ error: "Too many admin actions." }, { status: 429 });
  }

  try {
    const walletId = idSchema.parse((await params).walletId);
    const target = await db.wallet.findUnique({
      where: { id: walletId },
      select: {
        id: true,
        userId: true,
        address: true,
        network: true,
        isPrimary: true,
        user: {
          select: {
            slug: true,
            displayName: true,
            wallets: { orderBy: { createdAt: "asc" }, select: { id: true, isPrimary: true } },
            sessions: { where: { revokedAt: null }, select: { jti: true } }
          }
        }
      }
    });
    if (!target) return NextResponse.json({ error: "Wallet not found." }, { status: 404 });
    if (target.userId === admin.profileId || isAdminWallet(target.address)) {
      return NextResponse.json({ error: "Admin profile wallets cannot be removed here." }, { status: 400 });
    }
    if (target.user.wallets.length === 1) {
      return NextResponse.json({ error: "This is the account's only wallet. Remove the account instead." }, { status: 400 });
    }

    const replacement = target.user.wallets.find((wallet) => wallet.id !== target.id);
    await db.$transaction(async (transaction) => {
      if (target.isPrimary && replacement) {
        await transaction.wallet.update({ where: { id: replacement.id }, data: { isPrimary: true } });
      }
      await transaction.wallet.delete({ where: { id: target.id } });
      await transaction.session.updateMany({
        where: { userId: target.userId, revokedAt: null },
        data: { revokedAt: new Date() }
      });
    });
    await Promise.allSettled(target.user.sessions.map((session) => redis.del(`session:jti:${session.jti}`)));
    await writeAuditLog({
      event: "admin_wallet_deleted",
      wallet: admin.wallet,
      ip,
      userAgent: request.headers.get("user-agent"),
      metadata: {
        targetUserId: target.userId,
        targetName: target.user.displayName ?? target.user.slug ?? "Unnamed account",
        removedWallet: `${target.network}:${target.address}`
      }
    });
    return NextResponse.json({ ok: true, walletId: target.id, userId: target.userId });
  } catch (error) {
    await writeAuditLog({
      event: "admin_wallet_delete_failed",
      wallet: admin.wallet,
      ip,
      userAgent: request.headers.get("user-agent"),
      metadata: { reason: error instanceof Error ? error.message : "Unknown error" }
    });
    return NextResponse.json({ error: "Wallet removal failed." }, { status: 500 });
  }
}
