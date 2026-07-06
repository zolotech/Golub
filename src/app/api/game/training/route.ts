import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { purchaseBattleTraining } from "@/lib/battle-cards";
import { shouldWriteDatabase } from "@/lib/env";
import { checkRateLimit } from "@/lib/rate-limit";
import { getClientIp, isSameOrigin } from "@/lib/security";
import projectConfig from "@/config/project";

const schema = z.object({
  cardKey: z.string().min(3).max(200),
  itemId: z.enum(["field-drill", "power-session", "elite-camp"])
});

export async function POST(request: NextRequest) {
  if (!projectConfig.games.battleCardsEnabled) return NextResponse.json({ error: "Battle Cards are disabled." }, { status: 404 });
  if (!isSameOrigin(request.headers.get("origin"))) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  const session = await requireSession(request);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!shouldWriteDatabase()) return NextResponse.json({ error: "Card training requires profile storage." }, { status: 503 });
  const ip = getClientIp(request.headers.get("x-forwarded-for"), request.headers.get("x-real-ip"));
  if (!(await checkRateLimit(`game:training:${session.profileId}:${ip ?? "unknown"}`)).allowed) {
    return NextResponse.json({ error: "Too many training requests." }, { status: 429 });
  }
  try {
    const data = schema.parse(await request.json());
    return NextResponse.json(await purchaseBattleTraining(session.profileId, data.cardKey, data.itemId));
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Training unavailable." }, { status: 400 });
  }
}
