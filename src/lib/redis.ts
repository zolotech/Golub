import Redis from "ioredis";
import { env } from "@/lib/env";

const globalForRedis = globalThis as unknown as {
  redisClient?: Redis;
  redisReady?: boolean;
  memoryStore?: Map<string, { value: string; expiresAt: number | null }>;
};

const redisClient =
  globalForRedis.redisClient ??
  new Redis(env.REDIS_URL, {
    lazyConnect: true,
    connectTimeout: 2_500,
    maxRetriesPerRequest: 2,
    enableAutoPipelining: true,
    retryStrategy: () => null
  });

redisClient.on("error", () => {
  // Intentionally suppress noisy build-time connection errors when Redis is unavailable.
});

const memoryStore = globalForRedis.memoryStore ?? new Map<string, { value: string; expiresAt: number | null }>();

if (env.NODE_ENV !== "production") {
  globalForRedis.redisClient = redisClient;
  globalForRedis.memoryStore = memoryStore;
}

function isDevFallbackAllowed() {
  return env.NODE_ENV !== "production";
}

function now() {
  return Date.now();
}

function isExpired(entry: { value: string; expiresAt: number | null }) {
  return entry.expiresAt !== null && entry.expiresAt <= now();
}

function readMemory(key: string) {
  const entry = memoryStore.get(key);
  if (!entry) {
    return null;
  }

  if (isExpired(entry)) {
    memoryStore.delete(key);
    return null;
  }

  return entry;
}

async function ensureRedisReady() {
  if (globalForRedis.redisReady) {
    return true;
  }

  try {
    if (redisClient.status !== "ready") {
      await redisClient.connect();
    }
    globalForRedis.redisReady = true;
    return true;
  } catch {
    globalForRedis.redisReady = false;
    return false;
  }
}

type SetOption = "EX" | "NX";

function parseSetOptions(args: Array<string | number>) {
  let ttlSeconds: number | null = null;
  let nx = false;

  for (let i = 0; i < args.length; i += 1) {
    const token = args[i];
    if (token === "EX") {
      ttlSeconds = Number(args[i + 1]);
      i += 1;
    } else if (token === "NX") {
      nx = true;
    }
  }

  return { ttlSeconds, nx };
}

export const redis = {
  async get(key: string) {
    const ready = await ensureRedisReady();
    if (ready) {
      return redisClient.get(key);
    }

    if (!isDevFallbackAllowed()) {
      throw new Error("Redis is unavailable.");
    }

    return readMemory(key)?.value ?? null;
  },

  async set(key: string, value: string, ...args: Array<SetOption | number>) {
    const ready = await ensureRedisReady();
    if (ready) {
      return (redisClient.set as unknown as (...params: Array<string | number>) => Promise<string | null>)(
        key,
        value,
        ...args
      );
    }

    if (!isDevFallbackAllowed()) {
      throw new Error("Redis is unavailable.");
    }

    const { ttlSeconds, nx } = parseSetOptions(args as Array<string | number>);
    const existing = readMemory(key);
    if (nx && existing) {
      return null;
    }

    memoryStore.set(key, {
      value,
      expiresAt: ttlSeconds ? now() + ttlSeconds * 1000 : null
    });
    return "OK";
  },

  async del(key: string) {
    const ready = await ensureRedisReady();
    if (ready) {
      return redisClient.del(key);
    }

    if (!isDevFallbackAllowed()) {
      throw new Error("Redis is unavailable.");
    }

    const existed = readMemory(key);
    memoryStore.delete(key);
    return existed ? 1 : 0;
  },

  async incr(key: string) {
    const ready = await ensureRedisReady();
    if (ready) {
      return redisClient.incr(key);
    }

    if (!isDevFallbackAllowed()) {
      throw new Error("Redis is unavailable.");
    }

    const current = Number(readMemory(key)?.value ?? "0");
    const next = current + 1;
    memoryStore.set(key, { value: String(next), expiresAt: readMemory(key)?.expiresAt ?? null });
    return next;
  },

  async expire(key: string, ttlSeconds: number) {
    const ready = await ensureRedisReady();
    if (ready) {
      return redisClient.expire(key, ttlSeconds);
    }

    if (!isDevFallbackAllowed()) {
      throw new Error("Redis is unavailable.");
    }

    const entry = readMemory(key);
    if (!entry) {
      return 0;
    }

    memoryStore.set(key, { value: entry.value, expiresAt: now() + ttlSeconds * 1000 });
    return 1;
  }
};
