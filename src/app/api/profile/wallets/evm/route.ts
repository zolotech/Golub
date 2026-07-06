import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import projectConfig from "../../../../../../project.config";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { env, shouldWriteDatabase } from "@/lib/env";
import { checkRateLimit } from "@/lib/rate-limit";
import { getClientIp, isSameOrigin } from "@/lib/security";
import { verifySiwePayload } from "@/lib/siwe";

const schema = z.object({ message: z.string().min(1), signature: z.string().min(1) });
const LINK_STATEMENT = projectConfig.auth.linkEvmStatement;

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request.headers.get("origin"))) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  const session = await requireSession(request);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!shouldWriteDatabase()) return NextResponse.json({ error: "Profiles are not enabled." }, { status: 503 });
  const ip = getClientIp(request.headers.get("x-forwarded-for"), request.headers.get("x-real-ip"));
  if (!(await checkRateLimit(`link:evm:${session.profileId}:${ip ?? "unknown"}`)).allowed) {
    return NextResponse.json({ error: "Too many linking attempts." }, { status: 429 });
  }

  try {
    const payload = schema.parse(await request.json());
    const verified = await verifySiwePayload({
      ...payload,
      expectedDomain: new URL(env.NEXT_PUBLIC_APP_URL).host,
      expectedStatement: LINK_STATEMENT
    });
    const existing = await db.wallet.findUnique({ where: { network_address: { network: "EVM", address: verified.address } } });
    if (existing && existing.userId !== session.profileId) {
      return NextResponse.json({ error: "This wallet is already linked to another profile." }, { status: 409 });
    }
    const linkedWallet = existing ?? await db.wallet.create({ data: { network: "EVM", address: verified.address, userId: session.profileId } });
    return NextResponse.json({ ok: true, wallet: verified.address, walletId: linkedWallet.id });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Wallet linking failed." }, { status: 400 });
  }
}
