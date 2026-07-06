import { SignJWT, jwtVerify } from "jose";
import { randomUUID } from "node:crypto";
import { env } from "@/lib/env";
import type { AccessTier, SessionClaims, WalletNetwork } from "@/lib/types";

const secret = new TextEncoder().encode(env.JWT_SECRET);

export async function signSessionToken(
  wallet: string,
  tier: AccessTier,
  network: WalletNetwork = "EVM",
  profileId = `wallet:${wallet}`
) {
  const jti = randomUUID();
  const expiresInSeconds = env.JWT_TTL_SECONDS;
  const nowSeconds = Math.floor(Date.now() / 1000);

  const normalizedWallet = network === "EVM" ? wallet.toLowerCase() : wallet;
  const token = await new SignJWT({
    profileId,
    wallet: normalizedWallet,
    tier,
    network
  })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject(profileId)
    .setJti(jti)
    .setIssuedAt(nowSeconds)
    .setExpirationTime(nowSeconds + expiresInSeconds)
    .sign(secret);

  return {
    token,
    jti,
    expiresAt: new Date((nowSeconds + expiresInSeconds) * 1000)
  };
}

export async function verifySessionToken(token: string): Promise<SessionClaims> {
  const { payload } = await jwtVerify(token, secret, {
    algorithms: ["HS256"]
  });

  if (!payload.sub || !payload.jti || !payload.wallet || !payload.tier) {
    throw new Error("Malformed token payload.");
  }

  return {
    sub: payload.sub,
    profileId: String(payload.profileId ?? payload.sub),
    wallet: String(payload.wallet),
    tier: payload.tier as AccessTier,
    jti: payload.jti,
    network: payload.network === "SOLANA" ? "SOLANA" : "EVM"
  };
}
