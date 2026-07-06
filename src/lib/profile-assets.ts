import { db } from "@/lib/db";
import { getAccessNftGallery } from "@/lib/nft-gallery";
import { getSolanaHolderSummary } from "@/lib/solana-assets";

export type ProfileAvatarAsset = {
  key: string;
  name: string;
  collection: string;
  imageUrl: string;
  network: "EVM" | "SOLANA";
  wallet: string;
};

export async function getProfileAvatarAssets(profileId: string) {
  const wallets = await db.wallet.findMany({
    where: { userId: profileId },
    select: { network: true, address: true }
  });
  const results = await Promise.allSettled(wallets.map(async (wallet): Promise<ProfileAvatarAsset[]> => {
    if (wallet.network === "SOLANA") {
      const summary = await getSolanaHolderSummary(wallet.address);
      return summary.nfts.flatMap((nft) => nft.imageUrl ? [{
        key: `solana:${nft.id}`,
        name: nft.name,
        collection: "TOGA NFT",
        imageUrl: nft.imageUrl,
        network: "SOLANA" as const,
        wallet: wallet.address
      }] : []);
    }
    const gallery = await getAccessNftGallery(wallet.address);
    return gallery.collections.flatMap((collection) => collection.items.flatMap((item) => item.imageUrl ? [{
      key: `${collection.chain}:${collection.contractAddress}:${item.tokenId}`,
      name: item.name,
      collection: collection.collectionName,
      imageUrl: item.imageUrl,
      network: "EVM" as const,
      wallet: wallet.address
    }] : []));
  }));
  return results.flatMap((result) => result.status === "fulfilled" ? result.value : []);
}
