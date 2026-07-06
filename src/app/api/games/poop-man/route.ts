import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { shouldWriteDatabase } from "@/lib/env";
import { finishPoopManRun, getPoopManLeaderboard, startPoopManRun } from "@/lib/poop-man-leaderboard";
import { checkRateLimit } from "@/lib/rate-limit";
import { getClientIp, isSameOrigin } from "@/lib/security";
import projectConfig from "@/config/project";

const requestSchema = z.discriminatedUnion("command", [
  z.object({ command: z.literal("start"), level: z.number().int().min(1).max(3) }),
  z.object({
    command: z.literal("finish"),
    runId: z.string().min(10).max(100),
    score: z.number().int().min(0).max(2_000_000),
    poop: z.number().int().min(0).max(10_000),
    sheesh: z.number().int().min(0).max(1_000),
    keys: z.number().int().min(0).max(100),
    lives: z.number().int().min(0).max(3),
    level: z.number().int().min(1).max(3),
    durationMs: z.number().int().min(0).max(1_800_000),
    enemiesDefeated: z.number().int().min(0).max(10_000),
    bourishBonus: z.number().int().min(0).max(2_000_000),
    boogerBombs: z.number().int().min(0).max(20),
    skin: z.string().min(2).max(24),
    completed: z.boolean()
  })
]);

export async function GET(request: NextRequest) {
  if (!projectConfig.games.arcadeEnabled) return NextResponse.json({ error: "Arcade games are disabled." }, { status: 404 });
  const session = await requireSession(request);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json(await getPoopManLeaderboard(session.profileId));
}

export async function POST(request: NextRequest) {
  if (!projectConfig.games.arcadeEnabled) return NextResponse.json({ error: "Arcade games are disabled." }, { status: 404 });
  if (!isSameOrigin(request.headers.get("origin"))) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  const session = await requireSession(request);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!shouldWriteDatabase()) return NextResponse.json({ error: "Online arcade scores require profile storage." }, { status: 503 });
  let data: z.infer<typeof requestSchema>;
  try {
    data = requestSchema.parse(await request.json());
  } catch {
    return NextResponse.json({ error: "Invalid maze request." }, { status: 400 });
  }
  const ip = getClientIp(request.headers.get("x-forwarded-for"), request.headers.get("x-real-ip"));
  if (!(await checkRateLimit(`arcade:poop-man:${data.command}:${session.profileId}:${ip ?? "unknown"}`)).allowed) {
    return NextResponse.json({ error: "Too many maze requests." }, { status: 429 });
  }
  try {
    if (data.command === "start") return NextResponse.json(await startPoopManRun(session.profileId, data.level));
    const { runId, ...score } = data;
    return NextResponse.json(await finishPoopManRun(session.profileId, runId, score));
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Maze score unavailable." }, { status: 400 });
  }
}
