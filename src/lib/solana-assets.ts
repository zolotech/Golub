import { env } from "@/lib/env";
import { redis } from "@/lib/redis";
import projectConfig from "../../project.config";

export const TOGA_COLLECTION_ADDRESS = projectConfig.solana.collectionAddress;
export const TOGA_COIN_MINT = projectConfig.solana.rewardTokenMint;
export const TOGA_NFT_POINTS = projectConfig.solana.pointsPerNft;
export const TOGA_COIN_UNIT = projectConfig.solana.rewardTokenUnit;
const TOGA_COIN_DECIMALS = 9;
const TOGA_COIN_UNIT_RAW = BigInt(Math.max(TOGA_COIN_UNIT, 1)) * 10n ** BigInt(TOGA_COIN_DECIMALS);
const SOLANA_CACHE_TTL_SECONDS = 60 * 10;
const SOLANA_LEADERBOARD_TTL_SECONDS = 60 * 15;
const DAS_PAGE_SIZE = 1_000;

type DasAsset = {
  id?: string;
  content?: {
    metadata?: { name?: string };
    links?: { image?: string };
    files?: Array<{ uri?: string; cdn_uri?: string }>;
  };
  grouping?: Array<{ group_key?: string; group_value?: string }>;
  ownership?: { owner?: string };
};

type DasAssetResult = {
  items?: DasAsset[];
  total?: number;
};

type TokenAccount = {
  owner?: string;
  amount?: string | number;
};

type TokenAccountsResult = {
  token_accounts?: TokenAccount[];
  total?: number;
};

type SolanaRpcResponse<T> = {
  result?: T;
  error?: { message?: string };
};

export type TogaNft = {
  id: string;
  name: string;
  imageUrl: string | null;
};

export type SolanaHolderSummary = {
  wallet: string;
  nftCount: number;
  nfts: TogaNft[];
  nftPoints: number;
  coinBalance: string;
  coinPoints: number;
  totalPoints: number;
  hasAccess: boolean;
};

export type SolanaLeaderboardEntry = {
  wallet: string;
  rank: number;
  nftRank: number | null;
  coinRank: number | null;
  nftCount: number;
  nftPoints: number;
  coinBalance: string;
  coinPoints: number;
  totalPoints: number;
};

export type SolanaLeaderboard = {
  entries: SolanaLeaderboardEntry[];
  updatedAt: string;
};

function heliusEndpoint() {
  if (!env.HELIUS_API_KEY) {
    throw new Error("HELIUS_API_KEY is not configured.");
  }
  return `https://mainnet.helius-rpc.com/?api-key=${env.HELIUS_API_KEY}`;
}

async function heliusRpc<T>(method: string, params: unknown) {
  const response = await fetch(heliusEndpoint(), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    cache: "no-store"
  });
  const data = (await response.json()) as SolanaRpcResponse<T>;
  if (!response.ok || data.error || !data.result) {
    throw new Error(data.error?.message ?? `Helius returned ${response.status}.`);
  }
  return data.result;
}

function isTogaAsset(asset: DasAsset) {
  return asset.grouping?.some(
    (group) => group.group_key === "collection" && group.group_value === TOGA_COLLECTION_ADDRESS
  );
}

function buildTogaNft(asset: DasAsset): TogaNft | null {
  if (!asset.id || !isTogaAsset(asset)) return null;
  return {
    id: asset.id,
    name: asset.content?.metadata?.name?.trim() || "TOGA NFT",
    imageUrl: asset.content?.links?.image ?? asset.content?.files?.[0]?.cdn_uri ?? asset.content?.files?.[0]?.uri ?? null
  };
}

async function getAssetsByOwner(wallet: string) {
  const assets: DasAsset[] = [];
  for (let page = 1; page <= 100; page += 1) {
    const result = await heliusRpc<DasAssetResult>("getAssetsByOwner", {
      ownerAddress: wallet,
      page,
      limit: DAS_PAGE_SIZE,
      displayOptions: { showUnverifiedCollections: true }
    });
    const items = result.items ?? [];
    assets.push(...items);
    if (items.length < DAS_PAGE_SIZE) break;
  }
  return assets;
}

async function getCoinBalanceRaw(wallet: string) {
  const result = await heliusRpc<{ value?: Array<{ account?: { data?: { parsed?: { info?: { tokenAmount?: { amount?: string } } } } } }> }>(
    "getTokenAccountsByOwner",
    [wallet, { mint: TOGA_COIN_MINT }, { encoding: "jsonParsed" }]
  );
  return (result.value ?? []).reduce(
    (total, tokenAccount) => total + BigInt(tokenAccount.account?.data?.parsed?.info?.tokenAmount?.amount ?? "0"),
    0n
  );
}

function formatCoinBalance(rawBalance: bigint) {
  const whole = rawBalance / 10n ** BigInt(TOGA_COIN_DECIMALS);
  const fraction = rawBalance % 10n ** BigInt(TOGA_COIN_DECIMALS);
  const fractionText = fraction.toString().padStart(TOGA_COIN_DECIMALS, "0").replace(/0+$/, "").slice(0, 4);
  return fractionText ? `${whole}.${fractionText}` : whole.toString();
}

export async function getSolanaHolderSummary(wallet: string): Promise<SolanaHolderSummary> {
  const cacheKey = `solana:holder:v1:${wallet}`;
  const cached = await redis.get(cacheKey);
  if (cached) return JSON.parse(cached) as SolanaHolderSummary;

  const [assets, coinBalanceRaw] = await Promise.all([getAssetsByOwner(wallet), getCoinBalanceRaw(wallet)]);
  const nfts = assets.flatMap((asset) => buildTogaNft(asset) ?? []);
  const coinPoints = Number(coinBalanceRaw / TOGA_COIN_UNIT_RAW);
  const summary = {
    wallet,
    nftCount: nfts.length,
    nfts: nfts.slice(0, 100),
    nftPoints: nfts.length * TOGA_NFT_POINTS,
    coinBalance: formatCoinBalance(coinBalanceRaw),
    coinPoints,
    totalPoints: nfts.length * TOGA_NFT_POINTS + coinPoints,
    hasAccess: nfts.length > 0 || coinBalanceRaw >= TOGA_COIN_UNIT_RAW
  };
  await redis.set(cacheKey, JSON.stringify(summary), "EX", SOLANA_CACHE_TTL_SECONDS);
  return summary;
}

async function getCollectionAssets() {
  const assets: DasAsset[] = [];
  for (let page = 1; page <= 100; page += 1) {
    const result = await heliusRpc<DasAssetResult>("getAssetsByGroup", {
      groupKey: "collection",
      groupValue: TOGA_COLLECTION_ADDRESS,
      page,
      limit: DAS_PAGE_SIZE
    });
    const items = result.items ?? [];
    assets.push(...items);
    if (items.length < DAS_PAGE_SIZE) break;
  }
  return assets;
}

async function getCoinAccounts() {
  const accounts: TokenAccount[] = [];
  for (let page = 1; page <= 100; page += 1) {
    const result = await heliusRpc<TokenAccountsResult>("getTokenAccounts", {
      mint: TOGA_COIN_MINT,
      page,
      limit: DAS_PAGE_SIZE,
      displayOptions: { showZeroBalance: false }
    });
    const items = result.token_accounts ?? [];
    accounts.push(...items);
    if (items.length < DAS_PAGE_SIZE) break;
  }
  return accounts;
}

function applyRanks(entries: SolanaLeaderboardEntry[], field: "nftCount" | "coinPoints" | "totalPoints", rankField: "nftRank" | "coinRank" | "rank") {
  const ranked = entries.filter((entry) => entry[field] > 0).sort((left, right) => right[field] - left[field] || left.wallet.localeCompare(right.wallet));
  let previousValue: number | null = null;
  let previousRank = 0;
  ranked.forEach((entry, index) => {
    const rank = previousValue === entry[field] ? previousRank : index + 1;
    entry[rankField] = rank;
    previousValue = entry[field];
    previousRank = rank;
  });
}

export async function getSolanaLeaderboard(): Promise<SolanaLeaderboard> {
  const cacheKey = "solana:leaderboard:v1";
  const cached = await redis.get(cacheKey);
  if (cached) return JSON.parse(cached) as SolanaLeaderboard;

  const [assets, tokenAccounts] = await Promise.all([getCollectionAssets(), getCoinAccounts()]);
  const holders = new Map<string, { nftCount: number; coinRaw: bigint }>();
  assets.forEach((asset) => {
    const owner = asset.ownership?.owner;
    if (!owner) return;
    const current = holders.get(owner) ?? { nftCount: 0, coinRaw: 0n };
    current.nftCount += 1;
    holders.set(owner, current);
  });
  tokenAccounts.forEach((account) => {
    if (!account.owner) return;
    const current = holders.get(account.owner) ?? { nftCount: 0, coinRaw: 0n };
    current.coinRaw += BigInt(String(account.amount ?? 0));
    holders.set(account.owner, current);
  });

  const entries = Array.from(holders.entries()).map(([wallet, holding]) => {
    const coinPoints = Number(holding.coinRaw / TOGA_COIN_UNIT_RAW);
    return {
      wallet,
      rank: 0,
      nftRank: null,
      coinRank: null,
      nftCount: holding.nftCount,
      nftPoints: holding.nftCount * TOGA_NFT_POINTS,
      coinBalance: formatCoinBalance(holding.coinRaw),
      coinPoints,
      totalPoints: holding.nftCount * TOGA_NFT_POINTS + coinPoints
    };
  }).filter((entry) => entry.totalPoints > 0);

  applyRanks(entries, "nftCount", "nftRank");
  applyRanks(entries, "coinPoints", "coinRank");
  applyRanks(entries, "totalPoints", "rank");
  entries.sort((left, right) => left.rank - right.rank || left.wallet.localeCompare(right.wallet));
  const leaderboard = { entries, updatedAt: new Date().toISOString() };
  await redis.set(cacheKey, JSON.stringify(leaderboard), "EX", SOLANA_LEADERBOARD_TTL_SECONDS);
  return leaderboard;
}
