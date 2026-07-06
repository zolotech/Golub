import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { getHolderNftCount } from "@/lib/gate";
import { getSolanaHolderSummary } from "@/lib/solana-assets";

export async function GET(request: NextRequest) {
  const session = await requireSession(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const solanaSummary = session.network === "SOLANA" ? await getSolanaHolderSummary(session.wallet) : null;
  const totalOwned = solanaSummary?.nftCount ?? (await getHolderNftCount(session.wallet));
  const response = NextResponse.json({
    profileId: session.profileId,
    wallet: session.wallet,
    tier: session.tier,
    totalOwned,
    totalPoints: solanaSummary?.totalPoints,
    network: session.network
  });
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
