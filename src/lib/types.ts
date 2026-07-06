export const ACCESS_TIERS = ["NONE", "HOLDER"] as const;

export type AccessTier = (typeof ACCESS_TIERS)[number];
export const WALLET_NETWORKS = ["EVM", "SOLANA"] as const;
export type WalletNetwork = (typeof WALLET_NETWORKS)[number];

export type SessionClaims = {
  sub: string;
  profileId: string;
  wallet: string;
  tier: AccessTier;
  jti: string;
  network: WalletNetwork;
};
