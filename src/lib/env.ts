import { z } from "zod";
import projectConfig from "../../project.config";

const booleanStringSchema = z
  .enum(["true", "false"])
  .default("false")
  .transform((value) => value === "true");

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  NEXT_PUBLIC_APP_NAME: z.string().default(projectConfig.name),
  NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
  NEXT_PUBLIC_ETHEREUM_CHAIN_ID: z.coerce.number().int().positive().default(1),
  NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID: z.string().min(1).default("development-project-id"),

  JWT_SECRET: z.string().min(32).default("replace-this-jwt-secret-with-at-least-32-chars"),
  JWT_TTL_SECONDS: z.coerce.number().int().positive().default(60 * 60 * 4),

  REDIS_URL: z.string().min(1).default("redis://localhost:6379"),
  SIWE_NONCE_TTL_SECONDS: z.coerce.number().int().positive().default(300),
  HOLDER_CACHE_TTL_SECONDS: z.coerce.number().int().positive().default(60 * 60 * 4),
  RATE_LIMIT_TTL_SECONDS: z.coerce.number().int().positive().default(60),
  RATE_LIMIT_MAX_ATTEMPTS: z.coerce.number().int().positive().default(20),
  ENABLE_DATABASE_WRITES: booleanStringSchema,
  ALLOW_REMOTE_DATABASE: booleanStringSchema,
  ALLOW_REMOTE_REDIS: booleanStringSchema,

  ETHEREUM_RPC_PRIMARY: z.string().url().default("https://ethereum-rpc.publicnode.com"),
  ETHEREUM_RPC_FALLBACK_1: z.string().url().optional().or(z.literal("")),
  ETHEREUM_RPC_FALLBACK_2: z.string().url().optional().or(z.literal("")),
  BASE_RPC_PRIMARY: z.string().url().default("https://base-rpc.publicnode.com"),
  BASE_RPC_FALLBACK: z.string().url().optional().or(z.literal("")),
  ALCHEMY_API_KEY: z.string().optional().or(z.literal("")).default(""),
  ALCHEMY_NFT_API_BASE_URL: z.string().url().default("https://eth-mainnet.g.alchemy.com/nft/v3"),
  ETHERSCAN_API_KEY: z.string().optional().or(z.literal("")).default(""),
  OPENSEA_API_KEY: z.string().optional().or(z.literal("")).default(""),
  HELIUS_API_KEY: z.string().optional().or(z.literal("")).default(""),

  DATABASE_URL: z.string().min(1).default("postgresql://postgres:postgres@localhost:5432/golub_starter")
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const formatted = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("\n");
  throw new Error(`Invalid environment configuration:\n${formatted}`);
}

const productionErrors: string[] = [];

function isLocalServiceUrl(value: string) {
  try {
    const hostname = new URL(value).hostname.toLowerCase();
    return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1";
  } catch {
    return false;
  }
}

if (!parsed.data.ALLOW_REMOTE_DATABASE && !isLocalServiceUrl(parsed.data.DATABASE_URL)) {
  throw new Error("Remote DATABASE_URL blocked. Set ALLOW_REMOTE_DATABASE=true only for the new project's database.");
}

if (!parsed.data.ALLOW_REMOTE_REDIS && !isLocalServiceUrl(parsed.data.REDIS_URL)) {
  throw new Error("Remote REDIS_URL blocked. Set ALLOW_REMOTE_REDIS=true only for the new project's Redis instance.");
}

if (parsed.data.NODE_ENV === "production") {
  if (parsed.data.JWT_SECRET.startsWith("replace-this")) {
    productionErrors.push("JWT_SECRET must be set to a strong private value.");
  }

  if (
    parsed.data.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID === "development-project-id" ||
    parsed.data.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID === "your-walletconnect-project-id"
  ) {
    productionErrors.push("NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID must be configured.");
  }

  if (!parsed.data.ETHEREUM_RPC_PRIMARY) {
    productionErrors.push("ETHEREUM_RPC_PRIMARY must be configured.");
  }

}

if (productionErrors.length > 0) {
  throw new Error(`Unsafe production environment:\n${productionErrors.join("\n")}`);
}

export const env = parsed.data;

export function shouldWriteDatabase() {
  return env.ENABLE_DATABASE_WRITES;
}

export function hasAlchemyApiKey() {
  return Boolean(
    env.ALCHEMY_API_KEY
    && env.ALCHEMY_API_KEY !== "your-alchemy-api-key"
    && env.ALCHEMY_API_KEY !== "local-build-no-alchemy-requests"
  );
}
