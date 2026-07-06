import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { resolveWalletNames } from "@/lib/wallet-names";

const requestSchema = z.object({
  wallets: z.array(z.string().regex(/^0x[a-fA-F0-9]{40}$/)).max(50)
});

export async function POST(request: NextRequest) {
  const session = await requireSession(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { wallets } = requestSchema.parse(await request.json());
    return NextResponse.json(
      { names: await resolveWalletNames(wallets) },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch {
    return NextResponse.json({ error: "Invalid wallet list" }, { status: 400 });
  }
}
