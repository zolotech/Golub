import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { claimDailyXp } from "@/lib/holder-game";
import { checkRateLimit } from "@/lib/rate-limit";
import { getClientIp, isSameOrigin } from "@/lib/security";
import projectConfig from "@/config/project";
import { shouldWriteDatabase } from "@/lib/env";

export async function POST(request: NextRequest) {
  if (!projectConfig.games.gameHubEnabled) return NextResponse.json({ error: "Game Hub is disabled." }, { status: 404 });
  if (!shouldWriteDatabase()) return NextResponse.json({ error: "Connect the new Golubiro database to claim XP." }, { status: 503 });
  if (!isSameOrigin(request.headers.get("origin"))) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  }
  const session = await requireSession(request);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const ip = getClientIp(request.headers.get("x-forwarded-for"), request.headers.get("x-real-ip"));
  const limiter = await checkRateLimit(`game:daily:${session.profileId}:${ip ?? "unknown"}`);
  if (!limiter.allowed) return NextResponse.json({ error: "Too many claim attempts." }, { status: 429 });

  try {
    const result = await claimDailyXp(session.profileId);
    return NextResponse.json(result, { status: result.claimed ? 200 : 409 });
  } catch {
    return NextResponse.json({ error: "Daily claim is unavailable right now." }, { status: 503 });
  }
}
