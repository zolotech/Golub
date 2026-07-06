import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import projectConfig from "@/config/project";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { env, shouldWriteDatabase } from "@/lib/env";
import { checkRateLimit } from "@/lib/rate-limit";
import { getClientIp, isSameOrigin } from "@/lib/security";
import { verifySolanaPayload } from "@/lib/solana-auth";

const schema = z.object({
  wallet: z.string().min(32).max(44), message: z.string().min(1), signature: z.string().min(1),
  domain: z.string().min(1), uri: z.string().url(), nonce: z.string().min(16),
  issuedAt: z.string().datetime(), expirationTime: z.string().datetime(), purpose: z.literal("link")
});

export async function POST(request: NextRequest) {
  if (!projectConfig.solana.enabled) return NextResponse.json({ error: "Solana wallets are disabled." }, { status: 404 });
  if (!isSameOrigin(request.headers.get("origin"))) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  const session = await requireSession(request);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!shouldWriteDatabase()) return NextResponse.json({ error: "Profiles are not enabled." }, { status: 503 });
  const ip = getClientIp(request.headers.get("x-forwarded-for"), request.headers.get("x-real-ip"));
  if (!(await checkRateLimit(`link:solana:${session.profileId}:${ip ?? "unknown"}`)).allowed) {
    return NextResponse.json({ error: "Too many linking attempts." }, { status: 429 });
  }

  try {
    const payload = schema.parse(await request.json());
    const appUrl = new URL(env.NEXT_PUBLIC_APP_URL);
    const verified = await verifySolanaPayload({ ...payload, expectedDomain: appUrl.host, expectedOrigin: appUrl.origin });
    const existing = await db.wallet.findUnique({ where: { network_address: { network: "SOLANA", address: verified.address } } });
    if (existing && existing.userId !== session.profileId) {
      return NextResponse.json({ error: "This wallet is already linked to another profile." }, { status: 409 });
    }
    const linkedWallet = existing ?? await db.wallet.create({ data: { network: "SOLANA", address: verified.address, userId: session.profileId } });
    return NextResponse.json({ ok: true, wallet: verified.address, walletId: linkedWallet.id });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Wallet linking failed." }, { status: 400 });
  }
}
