import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { playBattleTurn, startDailyBattle } from "@/lib/battle-cards";
import { shouldWriteDatabase } from "@/lib/env";
import { checkRateLimit } from "@/lib/rate-limit";
import { getClientIp, isSameOrigin } from "@/lib/security";
import projectConfig from "@/config/project";

const schema = z.discriminatedUnion("command", [
  z.object({ command: z.literal("start") }),
  z.object({ command: z.literal("turn"), action: z.enum(["attack", "ability"]) })
]);

export async function POST(request: NextRequest) {
  if (!projectConfig.games.battleCardsEnabled) return NextResponse.json({ error: "Battle Cards are disabled." }, { status: 404 });
  if (!isSameOrigin(request.headers.get("origin"))) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  const session = await requireSession(request);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!shouldWriteDatabase()) return NextResponse.json({ error: "Daily battles require profile storage." }, { status: 503 });
  let data: z.infer<typeof schema>;
  try {
    data = schema.parse(await request.json());
  } catch {
    return NextResponse.json({ error: "Invalid battle action." }, { status: 400 });
  }
  const ip = getClientIp(request.headers.get("x-forwarded-for"), request.headers.get("x-real-ip"));
  if (!(await checkRateLimit(`game:battle:${data.command}:${session.profileId}:${ip ?? "unknown"}`)).allowed) {
    return NextResponse.json({ error: "Too many battle attempts." }, { status: 429 });
  }

  try {
    return NextResponse.json(data.command === "start"
      ? await startDailyBattle(session.profileId)
      : await playBattleTurn(session.profileId, data.action));
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Battle unavailable." }, { status: 400 });
  }
}
