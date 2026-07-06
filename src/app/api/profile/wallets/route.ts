import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { shouldWriteDatabase } from "@/lib/env";
import { checkRateLimit } from "@/lib/rate-limit";
import { redis } from "@/lib/redis";
import { getClientIp, isSameOrigin } from "@/lib/security";

const schema = z.object({ walletId: z.string().min(1).max(64) });

export async function DELETE(request: NextRequest) {
  if (!isSameOrigin(request.headers.get("origin"))) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  const session = await requireSession(request);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!shouldWriteDatabase()) return NextResponse.json({ error: "Profiles are not enabled." }, { status: 503 });
  const ip = getClientIp(request.headers.get("x-forwarded-for"), request.headers.get("x-real-ip"));
  if (!(await checkRateLimit(`unlink:${session.profileId}:${ip ?? "unknown"}`)).allowed) {
    return NextResponse.json({ error: "Too many wallet removal attempts." }, { status: 429 });
  }

  try {
    const { walletId } = schema.parse(await request.json());
    const wallet = await db.wallet.findFirst({
      where: { id: walletId, userId: session.profileId },
      select: { id: true, network: true, address: true, isPrimary: true }
    });
    if (!wallet) return NextResponse.json({ error: "Linked wallet not found." }, { status: 404 });
    if (wallet.isPrimary) return NextResponse.json({ error: "The primary wallet cannot be removed." }, { status: 400 });
    if (wallet.network === session.network && wallet.address === session.wallet) {
      return NextResponse.json({ error: "Sign in with your primary wallet before removing this wallet." }, { status: 400 });
    }

    const removed = await db.wallet.deleteMany({ where: { id: wallet.id, userId: session.profileId, isPrimary: false } });
    if (!removed.count) return NextResponse.json({ error: "The wallet could not be removed." }, { status: 409 });
    await redis.del("holder-game:leaderboard:v1").catch(() => undefined);
    return NextResponse.json({ ok: true, walletId: wallet.id });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Wallet removal failed." }, { status: 400 });
  }
}
