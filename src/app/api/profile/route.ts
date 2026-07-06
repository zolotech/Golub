import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { shouldWriteDatabase } from "@/lib/env";
import { isSameOrigin } from "@/lib/security";
import { getProfileAvatarAssets } from "@/lib/profile-assets";
import { profileInputSchema, profileValidationMessage } from "@/lib/profile-input";

async function loadProfile(profileId: string) {
  return db.user.findUnique({
    where: { id: profileId },
    select: {
      slug: true,
      displayName: true,
      bio: true,
      xHandle: true,
      discordUsername: true,
      avatarUrl: true,
      wallets: {
        orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
        select: { id: true, network: true, address: true, label: true, isPrimary: true }
      }
    }
  });
}

export async function GET(request: NextRequest) {
  const session = await requireSession(request);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!shouldWriteDatabase()) return NextResponse.json({ error: "Profiles are not enabled." }, { status: 503 });
  const profile = await loadProfile(session.profileId);
  if (!profile) return NextResponse.json({ error: "Profile not found." }, { status: 404 });
  return NextResponse.json({ profile });
}

export async function PATCH(request: NextRequest) {
  if (!isSameOrigin(request.headers.get("origin"))) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  const session = await requireSession(request);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!shouldWriteDatabase()) return NextResponse.json({ error: "Profiles are not enabled." }, { status: 503 });

  try {
    const data = profileInputSchema.parse(await request.json());
    if (data.avatarUrl) {
      const availableAssets = await getProfileAvatarAssets(session.profileId);
      if (!availableAssets.some((asset) => asset.imageUrl === data.avatarUrl)) {
        return NextResponse.json({ error: "Choose an NFT held by one of your linked wallets." }, { status: 400 });
      }
    }
    await db.$transaction(async (transaction) => {
      await transaction.user.update({
        where: { id: session.profileId },
        data: {
          slug: data.slug || null,
          displayName: data.displayName || null,
          bio: data.bio || null,
          xHandle: data.xHandle.replace(/^@/, "") || null,
          discordUsername: data.discordUsername || null,
          avatarUrl: data.avatarUrl || null
        }
      });
    });
    return NextResponse.json({ ok: true, profile: await loadProfile(session.profileId) });
  } catch (error) {
    const duplicateSlug = typeof error === "object" && error !== null && "code" in error && error.code === "P2002";
    const message = duplicateSlug
      ? "That profile URL is already taken."
      : error instanceof z.ZodError
        ? profileValidationMessage(error)
        : "Profile update failed. Please try again.";
    return NextResponse.json({ error: message }, { status: duplicateSlug ? 409 : 400 });
  }
}
