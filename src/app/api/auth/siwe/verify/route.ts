import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import projectConfig from "../../../../../../project.config";
import { writeAuditLog } from "@/lib/audit";
import { createSession, setSessionCookie } from "@/lib/auth";
import { env } from "@/lib/env";
import { getHolderNftCount, resolveTier } from "@/lib/gate";
import { checkRateLimit } from "@/lib/rate-limit";
import { getClientIp, isSameOrigin } from "@/lib/security";
import { verifySiwePayload } from "@/lib/siwe";

const payloadSchema = z.object({
  message: z.string().min(1),
  signature: z.string().min(1)
});

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (!isSameOrigin(origin)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  }

  const ip = getClientIp(request.headers.get("x-forwarded-for"), request.headers.get("x-real-ip"));
  const userAgent = request.headers.get("user-agent");
  const limiter = await checkRateLimit(`verify:${ip ?? "unknown"}`);

  if (!limiter.allowed) {
    await writeAuditLog({ event: "siwe_rate_limited", ip, userAgent });
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  let payload: z.infer<typeof payloadSchema>;
  try {
    payload = payloadSchema.parse(await request.json());
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  try {
    const expectedDomain = new URL(env.NEXT_PUBLIC_APP_URL).host;
    const verified = await verifySiwePayload({
      message: payload.message,
      signature: payload.signature,
      expectedDomain,
      expectedStatement: projectConfig.auth.signInStatement
    });

    const tier = await resolveTier(verified.address);
    if (tier === "NONE") {
      await writeAuditLog({
        event: "gate_fail",
        wallet: verified.address,
        ip,
        userAgent
      });

      return NextResponse.json(
        {
          error: projectConfig.auth.accessDeniedMessage
        },
        { status: 403 }
      );
    }

    const session = await createSession(verified.address, tier, "EVM");
    const totalOwned = await getHolderNftCount(verified.address);
    const response = NextResponse.json({
      ok: true,
      tier,
      wallet: verified.address,
      totalOwned,
      network: "EVM"
    });

    setSessionCookie(response, session.token, session.expiresAt);
    await writeAuditLog({
      event: "gate_pass",
      wallet: verified.address,
      ip,
      userAgent,
      metadata: { tier }
    });

    return response;
  } catch (error) {
    const reason = error instanceof Error ? error.message : "unknown";
    await writeAuditLog({
      event: "siwe_verify_failed",
      ip,
      userAgent,
      metadata: {
        reason
      }
    });

    return NextResponse.json(
      {
        error: "SIWE verification failed",
        reason: env.NODE_ENV !== "production" ? reason : undefined
      },
      { status: 401 }
    );
  }
}
