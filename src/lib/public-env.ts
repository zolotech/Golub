import { z } from "zod";
import projectConfig from "../../project.config";

const publicEnvSchema = z.object({
  NEXT_PUBLIC_APP_NAME: z.string().default(projectConfig.name),
  NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
  NEXT_PUBLIC_ETHEREUM_CHAIN_ID: z.coerce.number().int().positive().default(1),
  NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID: z.string().min(1).default("development-project-id"),
  NEXT_PUBLIC_ETHEREUM_RPC_URL: z.string().url().default("https://ethereum-rpc.publicnode.com")
});

const parsed = publicEnvSchema.safeParse({
  NEXT_PUBLIC_APP_NAME: process.env.NEXT_PUBLIC_APP_NAME,
  NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
  NEXT_PUBLIC_ETHEREUM_CHAIN_ID: process.env.NEXT_PUBLIC_ETHEREUM_CHAIN_ID,
  NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID: process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID,
  NEXT_PUBLIC_ETHEREUM_RPC_URL: process.env.NEXT_PUBLIC_ETHEREUM_RPC_URL
});

if (!parsed.success) {
  const formatted = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("\n");
  throw new Error(`Invalid public environment configuration:\n${formatted}`);
}

export const publicEnv = parsed.data;
