export type BattleStatKey = "attack" | "defence" | "speed" | "luck" | "health" | "specialPower";

export type BattleStats = Record<BattleStatKey, number>;

export type BattleCollectionId = "alpha-pass" | "phase-blue" | "toga-nft" | "phase-2" | "plushie-pals";

export type BattleCardCollectionConfig = {
  id: BattleCollectionId;
  name: string;
  slug: string;
  url: string;
  role: string;
  className: string;
  mainStat: BattleStatKey;
  allowedTraits: readonly string[];
  ignoredTraits: readonly string[];
  baseStats: BattleStats;
  powerRatingMultiplier: number;
  ability: {
    name: string;
    description: string;
  };
};

export const BATTLE_CARD_COLLECTIONS: Record<BattleCollectionId, BattleCardCollectionConfig> = {
  "alpha-pass": {
    id: "alpha-pass",
    name: "AlphaPass",
    slug: "alphapass-1",
    url: "https://opensea.io/collection/alphapass-1",
    role: "Defence / Tank",
    className: "Tank",
    mainStat: "defence",
    allowedTraits: ["Battle Score", "Color", "Role"],
    ignoredTraits: ["Alpha Points", "Epoch", "1UP"],
    baseStats: { attack: 40, defence: 85, speed: 35, luck: 45, health: 100, specialPower: 75 },
    powerRatingMultiplier: 1.25,
    ability: {
      name: "Alpha Shield",
      description: "Reduces incoming damage using Defence and Special Power."
    }
  },
  "phase-blue": {
    id: "phase-blue",
    name: "Phase Blue",
    slug: "bbnft-phase-blue",
    url: "https://opensea.io/collection/bbnft-phase-blue",
    role: "Attack / Charge",
    className: "Charger",
    mainStat: "attack",
    allowedTraits: ["Color", "Role"],
    ignoredTraits: ["Battle Score", "Bullets"],
    baseStats: { attack: 90, defence: 50, speed: 60, luck: 40, health: 80, specialPower: 75 },
    powerRatingMultiplier: 1.15,
    ability: {
      name: "Bull Charge",
      description: "Deals first-strike damage powered by Attack and Speed."
    }
  },
  "toga-nft": {
    id: "toga-nft",
    name: "TOGA NFT",
    slug: "toga_nft",
    url: "https://magiceden.io/marketplace/toga_nft",
    role: "Poison / Trickery",
    className: "Trickster",
    mainStat: "luck",
    allowedTraits: [],
    ignoredTraits: ["*"],
    baseStats: { attack: 55, defence: 35, speed: 70, luck: 90, health: 65, specialPower: 85 },
    powerRatingMultiplier: 0.94,
    ability: {
      name: "Toga Trick",
      description: "Uses Luck and Special Power to poison and confuse enemies."
    }
  },
  "phase-2": {
    id: "phase-2",
    name: "Phase Two",
    slug: "phasetwo",
    url: "https://opensea.io/collection/phasetwo",
    role: "Strength / Brawler",
    className: "Brawler",
    mainStat: "attack",
    allowedTraits: ["1/1", "Accessories", "Clothing", "Fur", "Head", "Horns"],
    ignoredTraits: [],
    baseStats: { attack: 85, defence: 70, speed: 55, luck: 50, health: 95, specialPower: 80 },
    powerRatingMultiplier: 1,
    ability: {
      name: "Hybrid Smash",
      description: "Deals heavy damage enhanced by approved trait combinations."
    }
  },
  "plushie-pals": {
    id: "plushie-pals",
    name: "Plushie Pals",
    slug: "plushie-pals-4",
    url: "https://opensea.io/collection/plushie-pals-4",
    role: "Speed / Stealth",
    className: "Stealth",
    mainStat: "speed",
    allowedTraits: [],
    ignoredTraits: ["*"],
    baseStats: { attack: 45, defence: 40, speed: 95, luck: 75, health: 60, specialPower: 85 },
    powerRatingMultiplier: 0.98,
    ability: {
      name: "Plushie Dodge",
      description: "Uses Speed and Luck for a chance to evade all incoming damage."
    }
  }
};

export const BATTLE_COLLECTION_ORDER: BattleCollectionId[] = [
  "alpha-pass",
  "phase-blue",
  "phase-2",
  "plushie-pals",
  "toga-nft"
];
