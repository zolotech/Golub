import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { finishBoureyRun, getBoureyLeaderboard, startBoureyRun } from "@/lib/bourey-leaderboard";
import { shouldWriteDatabase } from "@/lib/env";
import { checkRateLimit } from "@/lib/rate-limit";
import { getClientIp, isSameOrigin } from "@/lib/security";
import projectConfig from "@/config/project";

const requestSchema = z.discriminatedUnion("command", [
  z.object({ command: z.literal("start") }),
  z.object({
    command: z.literal("finish"),
    runId: z.string().min(10).max(100),
    score: z.number().int().min(0).max(2_000_000),
    distance: z.number().int().min(0).max(1_000_000),
    poop: z.number().int().min(0).max(100_000),
    gateways: z.number().int().min(0).max(100_000)
  })
]);

export async function GET(request: NextRequest) {
  if (!projectConfig.games.arcadeEnabled) return NextResponse.json({ error: "Arcade games are disabled." }, { status: 404 });
  const session = await requireSession(request);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json(await getBoureyLeaderboard(session.profileId));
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
    return NextResponse.json({ error: "Invalid arcade request." }, { status: 400 });
  }
  const ip = getClientIp(request.headers.get("x-forwarded-for"), request.headers.get("x-real-ip"));
  if (!(await checkRateLimit(`arcade:bourey:${data.command}:${session.profileId}:${ip ?? "unknown"}`)).allowed) {
    return NextResponse.json({ error: "Too many arcade requests." }, { status: 429 });
  }
  try {
    if (data.command === "start") return NextResponse.json(await startBoureyRun(session.profileId));
    const { runId, score, distance, poop, gateways } = data;
    return NextResponse.json(await finishBoureyRun(session.profileId, runId, { score, distance, poop, gateways }));
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Arcade score unavailable." }, { status: 400 });
  }
}
