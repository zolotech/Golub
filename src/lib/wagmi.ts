"use client";

import { getDefaultConfig } from "@rainbow-me/rainbowkit";
import { http } from "wagmi";
import { defineChain } from "viem";
import { publicEnv } from "@/lib/public-env";
import projectConfig from "../../project.config";

export const ethereumChain = defineChain({
  id: publicEnv.NEXT_PUBLIC_ETHEREUM_CHAIN_ID,
  name: projectConfig.wallet.chainName,
  nativeCurrency: {
    name: projectConfig.wallet.nativeCurrencyName,
    symbol: projectConfig.wallet.nativeCurrencySymbol,
    decimals: 18
  },
  rpcUrls: {
    default: {
      http: [publicEnv.NEXT_PUBLIC_ETHEREUM_RPC_URL]
    },
    public: {
      http: [publicEnv.NEXT_PUBLIC_ETHEREUM_RPC_URL]
    }
  }
});

export const wagmiConfig = getDefaultConfig({
  appName: publicEnv.NEXT_PUBLIC_APP_NAME,
  projectId: publicEnv.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID,
  chains: [ethereumChain],
  transports: {
    [ethereumChain.id]: http(publicEnv.NEXT_PUBLIC_ETHEREUM_RPC_URL)
  },
  ssr: true
});
