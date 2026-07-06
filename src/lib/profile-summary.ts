import { BEAR_BULL_CONTRACTS } from "@/lib/bear-bull";
import { db } from "@/lib/db";
import { getAccessNftGallery } from "@/lib/nft-gallery";
import type { AccessNft, AccessNftCollectionGallery, AccessNftGallery } from "@/lib/nft-gallery";
import { getCollectionPointValue } from "@/lib/points";
import { getSolanaHolderSummary, TOGA_NFT_POINTS } from "@/lib/solana-assets";
import type { SolanaHolderSummary, TogaNft } from "@/lib/solana-assets";
import { shouldWriteDatabase } from "@/lib/env";
import projectConfig from "@/config/project";
import type { WalletNetwork } from "@/lib/types";

export type ProfileCollectionSummary = {
  id: string;
  name: string;
  owned: number;
  points: number;
};

export type ProfileDashboardSummary = {
  totalHeld: number;
  totalPoints: number;
  heldCollections: number;
  totalCollections: number;
  holderDays: number;
  heldSince: string | null;
  walletCount: number;
  collections: ProfileCollectionSummary[];
};

export type ProfileDashboardData = {
  summary: ProfileDashboardSummary;
  evmGallery: AccessNftGallery | null;
  solanaSummary: SolanaHolderSummary | null;
  evmWallets: string[];
  solanaWallets: string[];
};

function earliestDate(values: Array<string | null>) {
  return values.flatMap((value) => value ? [value] : []).sort((left, right) => new Date(left).getTime() - new Date(right).getTime())[0] ?? null;
}

function holderDays(heldSince: string | null) {
  return heldSince ? Math.max(0, Math.floor((Date.now() - new Date(heldSince).getTime()) / 86_400_000)) : 0;
}

function mergeItems(collections: AccessNftCollectionGallery[]) {
  const items = new Map<string, AccessNft>();
  collections.forEach((collection) => collection.items.forEach((item) => {
    const existing = items.get(item.tokenId);
    items.set(item.tokenId, existing ? { ...existing, quantity: existing.quantity + item.quantity } : { ...item });
  }));
  return Array.from(items.values());
}

function mergeEvmGalleries(galleries: AccessNftGallery[]): AccessNftGallery | null {
  if (!galleries.length) return null;
  const collections = BEAR_BULL_CONTRACTS.flatMap((contract) => {
    const matches = galleries.flatMap((gallery) => gallery.collections.filter((collection) => collection.id === contract.id));
    const first = matches[0];
    if (!first) return [];
    const items = mergeItems(matches);
    const heldSince = earliestDate(matches.map((collection) => collection.heldSince));
    const warnings = Array.from(new Set(matches.flatMap((collection) => collection.warning ? [collection.warning] : [])));
    return [{
      ...first,
      totalOwned: matches.reduce((total, collection) => total + collection.totalOwned, 0),
      displayed: items.length,
      items,
      heldSince,
      holderDays: heldSince ? holderDays(heldSince) : null,
      warning: warnings.join(" ") || null
    }];
  });
  const heldSince = earliestDate(galleries.map((gallery) => gallery.heldSince));
  const warnings = Array.from(new Set(galleries.flatMap((gallery) => gallery.warning ? [gallery.warning] : [])));
  return {
    wallet: "linked profile wallets",
    totalOwned: collections.reduce((total, collection) => total + collection.totalOwned, 0),
    heldSince,
    holderDays: heldSince ? holderDays(heldSince) : null,
    collections,
    warning: warnings.join(" ") || null
  };
}

function mergeSolanaSummaries(summaries: SolanaHolderSummary[]): SolanaHolderSummary | null {
  if (!summaries.length) return null;
  const nftMap = new Map<string, TogaNft>();
  summaries.forEach((summary) => summary.nfts.forEach((nft) => nftMap.set(nft.id, nft)));
  const nfts = Array.from(nftMap.values());
  const coinBalance = summaries.reduce((total, summary) => total + Number(summary.coinBalance), 0);
  const coinPoints = summaries.reduce((total, summary) => total + summary.coinPoints, 0);
  return {
    wallet: "linked profile wallets",
    nftCount: summaries.reduce((total, summary) => total + summary.nftCount, 0),
    nfts,
    nftPoints: summaries.reduce((total, summary) => total + summary.nftPoints, 0),
    coinBalance: String(coinBalance),
    coinPoints,
    totalPoints: summaries.reduce((total, summary) => total + summary.totalPoints, 0),
    hasAccess: summaries.some((summary) => summary.hasAccess)
  };
}

export async function getProfileDashboardData(
  profileId: string,
  fallbackWallet?: { network: WalletNetwork; address: string }
): Promise<ProfileDashboardData> {
  const fallbackWallets = fallbackWallet ? [fallbackWallet] : [];
  const wallets = shouldWriteDatabase()
    ? await db.wallet.findMany({
        where: { userId: profileId },
        select: { network: true, address: true }
      }).catch(() => fallbackWallets)
    : fallbackWallets;
  const evmWallets = wallets.filter((wallet) => wallet.network === "EVM");
  const solanaWallets = projectConfig.solana.enabled
    ? wallets.filter((wallet) => wallet.network === "SOLANA")
    : [];
  const [evmResults, solanaResults] = await Promise.all([
    Promise.allSettled(evmWallets.map((wallet) => getAccessNftGallery(wallet.address))),
    projectConfig.solana.enabled
      ? Promise.allSettled(solanaWallets.map((wallet) => getSolanaHolderSummary(wallet.address)))
      : Promise.resolve([])
  ]);
  const evmGalleries = evmResults.flatMap((result) => result.status === "fulfilled" ? [result.value] : []);
  const solanaSummaries = solanaResults.flatMap((result) => result.status === "fulfilled" ? [result.value] : []);
  const evmGallery = mergeEvmGalleries(evmGalleries);
  const solanaSummary = mergeSolanaSummaries(solanaSummaries);

  const collections: ProfileCollectionSummary[] = BEAR_BULL_CONTRACTS.map((contract) => {
    const owned = evmGalleries.reduce((total, gallery) => {
      const collection = gallery.collections.find((item) => item.id === contract.id);
      return total + (collection?.totalOwned ?? 0);
    }, 0);
    return { id: contract.id, name: contract.name, owned, points: owned * getCollectionPointValue(contract.id) };
  });
  const togaNfts = solanaSummaries.reduce((total, summary) => total + summary.nftCount, 0);
  const togaNftPoints = togaNfts * TOGA_NFT_POINTS;
  const togaCoinBalance = solanaSummaries.reduce((total, summary) => total + Number(summary.coinBalance), 0);
  const togaCoinPoints = solanaSummaries.reduce((total, summary) => total + summary.coinPoints, 0);
  if (projectConfig.solana.enabled) {
    collections.push(
      { id: "toga-nft", name: "TOGA NFT", owned: togaNfts, points: togaNftPoints },
      { id: "toga-coin", name: "TOGA coin", owned: togaCoinBalance, points: togaCoinPoints }
    );
  }

  const heldSince = earliestDate(evmGalleries.map((gallery) => gallery.heldSince));
  const summary = {
    totalHeld: collections.filter((collection) => collection.id !== "toga-coin").reduce((total, collection) => total + collection.owned, 0),
    totalPoints: collections.reduce((total, collection) => total + collection.points, 0),
    heldCollections: collections.filter((collection) => collection.owned > 0).length,
    totalCollections: collections.length,
    holderDays: holderDays(heldSince),
    heldSince,
    walletCount: wallets.length,
    collections: collections.filter((collection) => collection.owned > 0)
  };
  return {
    summary,
    evmGallery,
    solanaSummary,
    evmWallets: evmWallets.map((wallet) => wallet.address),
    solanaWallets: solanaWallets.map((wallet) => wallet.address)
  };
}

export async function getProfileDashboardSummary(profileId: string): Promise<ProfileDashboardSummary> {
  return (await getProfileDashboardData(profileId)).summary;
}
