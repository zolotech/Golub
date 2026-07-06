import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { saveBattleLoadout } from "@/lib/battle-cards";
import { shouldWriteDatabase } from "@/lib/env";
import { checkRateLimit } from "@/lib/rate-limit";
import { getClientIp, isSameOrigin } from "@/lib/security";
import projectConfig from "@/config/project";

const schema = z.object({
  name: z.string().trim().min(1).max(30).default("Main Squad"),
  cardKeys: z.array(z.string().min(3).max(180)).length(3)
});

export async function PUT(request: NextRequest) {
  if (!projectConfig.games.battleCardsEnabled) return NextResponse.json({ error: "Battle Cards are disabled." }, { status: 404 });
  if (!isSameOrigin(request.headers.get("origin"))) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  const session = await requireSession(request);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!shouldWriteDatabase()) return NextResponse.json({ error: "Saved squads require profile storage." }, { status: 503 });
  const ip = getClientIp(request.headers.get("x-forwarded-for"), request.headers.get("x-real-ip"));
  if (!(await checkRateLimit(`game:deck:${session.profileId}:${ip ?? "unknown"}`)).allowed) {
    return NextResponse.json({ error: "Too many squad updates." }, { status: 429 });
  }

  try {
    const data = schema.parse(await request.json());
    return NextResponse.json({ ok: true, loadout: await saveBattleLoadout(session.profileId, data.name, data.cardKeys) });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Squad could not be saved." }, { status: 400 });
  }
}
