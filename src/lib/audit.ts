import { db } from "@/lib/db";
import { shouldWriteDatabase } from "@/lib/env";
import type { Prisma } from "@prisma/client";

type AuditInput = {
  event: string;
  wallet?: string;
  ip?: string | null;
  userAgent?: string | null;
  metadata?: Prisma.InputJsonValue;
};

function timeoutAfter(ms: number) {
  return new Promise<never>((_, reject) => {
    setTimeout(() => reject(new Error("Audit logging timed out.")), ms);
  });
}

export async function writeAuditLog(input: AuditInput) {
  if (!shouldWriteDatabase()) {
    return;
  }

  try {
    await Promise.race([
      db.auditLog.create({
        data: {
          event: input.event,
          wallet: input.wallet?.toLowerCase(),
          ip: input.ip ?? null,
          userAgent: input.userAgent ?? null,
          metadata: input.metadata
        }
      }),
      timeoutAfter(1_000)
    ]);
  } catch (error) {
    // Audit logging should never block auth/content flows.
    // Keep visibility in logs while failing open.
    if (process.env.NODE_ENV !== "test") {
      console.warn("[audit] write failed:", error);
    }
  }
}
