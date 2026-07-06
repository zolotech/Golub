import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { getProfileAvatarAssets } from "@/lib/profile-assets";

export async function GET(request: NextRequest) {
  const session = await requireSession(request);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const assets = await getProfileAvatarAssets(session.profileId);
  return NextResponse.json({ assets }, { headers: { "Cache-Control": "private, no-store" } });
}
