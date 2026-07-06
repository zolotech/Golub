import type { NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import type { SessionClaims } from "@/lib/types";
import projectConfig from "../../project.config";

export const ADMIN_EVM_WALLET = projectConfig.wallet.adminEvmWallet;

export async function isAdminProfile(profileId: string) {
  if (!ADMIN_EVM_WALLET) return false;
  const adminWallet = await db.wallet.findFirst({
    where: {
      userId: profileId,
      network: "EVM",
      address: { equals: ADMIN_EVM_WALLET, mode: "insensitive" }
    },
    select: { id: true }
  });
  return Boolean(adminWallet);
}

export async function requireAdminSession(request: NextRequest): Promise<SessionClaims | null> {
  const session = await requireSession(request);
  if (!session || !(await isAdminProfile(session.profileId))) return null;
  return session;
}

export function isAdminWallet(address: string) {
  return Boolean(ADMIN_EVM_WALLET && address.toLowerCase() === ADMIN_EVM_WALLET.toLowerCase());
}
