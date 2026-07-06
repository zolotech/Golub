import type { BearBullContract } from "@/lib/bear-bull";
import projectConfig from "../../project.config";

export const COLLECTION_POINT_VALUES: Record<string, number> = Object.fromEntries(
  projectConfig.nftCollections.map((collection) => [collection.id, collection.pointsPerToken])
);

export function getCollectionPointValue(collectionId: BearBullContract["id"]) {
  return COLLECTION_POINT_VALUES[collectionId] ?? 0;
}

export function getCollectionPoints(collectionId: BearBullContract["id"], totalOwned: number) {
  return getCollectionPointValue(collectionId) * totalOwned;
}

export function getTotalPoints(
  collections: Array<{ id: BearBullContract["id"]; totalOwned: number }>
) {
  return collections.reduce(
    (total, collection) => total + getCollectionPoints(collection.id, collection.totalOwned),
    0
  );
}
