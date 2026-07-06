import { env } from "@/lib/env";
import { redis } from "@/lib/redis";

export async function checkRateLimit(key: string) {
  const bucket = `ratelimit:${key}`;
  const attempts = await redis.incr(bucket);

  if (attempts === 1) {
    await redis.expire(bucket, env.RATE_LIMIT_TTL_SECONDS);
  }

  return {
    allowed: attempts <= env.RATE_LIMIT_MAX_ATTEMPTS,
    attempts
  };
}
