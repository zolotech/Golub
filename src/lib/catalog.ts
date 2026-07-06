import type { AccessTier } from "@/lib/types";

export const TIER_LABEL: Record<AccessTier, string> = {
  NONE: "No qualifying NFT",
  HOLDER: "Golubiro holder"
};

export function getAccessibleCourses() {
  return [];
}
