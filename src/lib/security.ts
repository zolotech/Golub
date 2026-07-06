import { env } from "@/lib/env";

export function isSameOrigin(originHeader: string | null) {
  if (!originHeader) {
    return false;
  }

  try {
    const requestOrigin = new URL(originHeader).origin;
    const appOrigin = new URL(env.NEXT_PUBLIC_APP_URL).origin;
    return requestOrigin === appOrigin;
  } catch {
    return false;
  }
}

export function getClientIp(forwardedFor: string | null, realIp: string | null) {
  if (realIp) {
    return realIp;
  }

  if (!forwardedFor) {
    return null;
  }

  return forwardedFor.split(",")[0]?.trim() ?? null;
}
