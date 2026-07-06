import { type Address, createPublicClient, fallback, http, type PublicClient } from "viem";
import type { Chain } from "viem/chains";
import { env } from "@/lib/env";

const ethereumMainnet: Chain = {
  id: env.NEXT_PUBLIC_ETHEREUM_CHAIN_ID,
  name: "Ethereum",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: {
    default: { http: [env.ETHEREUM_RPC_PRIMARY] },
    public: { http: [env.ETHEREUM_RPC_PRIMARY] }
  }
};

const baseMainnet: Chain = {
  id: 8453,
  name: "Base",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: {
    default: { http: [env.BASE_RPC_PRIMARY] },
    public: { http: [env.BASE_RPC_PRIMARY] }
  }
};

let client: PublicClient | undefined;
let baseClient: PublicClient | undefined;

export function getEthereumClient() {
  if (!client) {
    const ethereumRpcUrls = [
      env.ETHEREUM_RPC_PRIMARY,
      env.ETHEREUM_RPC_FALLBACK_1,
      env.ETHEREUM_RPC_FALLBACK_2
    ].filter((url): url is string => Boolean(url));

    client = createPublicClient({
      chain: ethereumMainnet,
      transport: fallback(
        ethereumRpcUrls.map((url) =>
          http(url, {
            timeout: 7_500,
            retryCount: 1
          })
        ),
        {
          rank: true,
          retryCount: 1
        }
      )
    });
  }

  return client;
}

export function getBaseClient() {
  if (!baseClient) {
    const rpcUrls = [env.BASE_RPC_PRIMARY, env.BASE_RPC_FALLBACK].filter(
      (url): url is string => Boolean(url)
    );
    baseClient = createPublicClient({
      chain: baseMainnet,
      transport: fallback(
        rpcUrls.map((url) => http(url, { timeout: 7_500, retryCount: 1 })),
        { rank: true, retryCount: 1 }
      )
    });
  }
  return baseClient;
}

export function asAddress(value: string) {
  return value as Address;
}
