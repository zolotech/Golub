import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { writeAuditLog } from "@/lib/audit";
import { requireSession } from "@/lib/auth";
import { checkRateLimit } from "@/lib/rate-limit";
import { getClientIp, isSameOrigin } from "@/lib/security";

const errorSchema = z.object({
  kind: z.enum(["runtime", "promise", "api", "boundary", "network"]),
  message: z.string().trim().min(1).max(500),
  path: z.string().trim().max(300).optional(),
  source: z.string().trim().max(300).optional(),
  stack: z.string().trim().max(2_000).optional(),
  status: z.number().int().min(400).max(599).optional(),
  method: z.string().trim().max(10).optional()
});

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request.headers.get("origin"))) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  const ip = getClientIp(request.headers.get("x-forwarded-for"), request.headers.get("x-real-ip"));
  try {
    if (!(await checkRateLimit(`user-error:${ip ?? "unknown"}`)).allowed) return new NextResponse(null, { status: 204 });
    const payload = errorSchema.parse(await request.json());
    const session = await requireSession(request).catch(() => null);
    await writeAuditLog({
      event: payload.kind === "api" ? "user_api_error" : "user_client_error",
      wallet: session?.wallet,
      ip,
      userAgent: request.headers.get("user-agent"),
      metadata: payload
    });
  } catch {
    // Error reporting must never create another user-facing failure.
  }
  return new NextResponse(null, { status: 204 });
}
