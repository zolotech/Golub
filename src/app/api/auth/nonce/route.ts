import { NextRequest, NextResponse } from "next/server";
import { writeAuditLog } from "@/lib/audit";
import { issueNonce } from "@/lib/siwe";
import { checkRateLimit } from "@/lib/rate-limit";
import { getClientIp } from "@/lib/security";

export async function GET(request: NextRequest) {
  const ip = getClientIp(request.headers.get("x-forwarded-for"), request.headers.get("x-real-ip"));
  const userAgent = request.headers.get("user-agent");
  const limiter = await checkRateLimit(`nonce:${ip ?? "unknown"}`);

  if (!limiter.allowed) {
    await writeAuditLog({
      event: "nonce_rate_limited",
      ip,
      userAgent
    });
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  const nonce = await issueNonce();
  await writeAuditLog({
    event: "nonce_issued",
    ip,
    userAgent
  });

  return NextResponse.json({ nonce });
}
